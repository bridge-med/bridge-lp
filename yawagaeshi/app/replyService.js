/* =========================================================================
 * やわ返 — replyService.js
 * 返信生成の「サービス層」。画面(app.js)はこの層だけを呼ぶ。
 *
 *   generateReplies(request): Promise<ReplyGenerateResult>
 *   regenerate(request, label, mode): Promise<ReplySuggestion>   // もっと丁寧に / もっと短く
 *
 * プロバイダ切り替え式（APIキーはフロントに置かない）：
 *     スマホアプリ → 自前API(Cloudflare Worker) → Gemini API
 *   provider が 'remote' かつ endpoint が設定されていれば自前APIを叩く。
 *   未設定／失敗時は必ずモック生成にフォールバックするので、体験は止まらない。
 *
 * ▼ 連携を有効にする手順
 *   1) yawagaeshi/worker を Cloudflare にデプロイ（worker/README 参照）
 *   2) 下の REPLY_ENDPOINT に Worker の URL を設定し、REPLY_PROVIDER='remote'
 *      （コードを触らずに端末だけで切り替える場合は localStorage:
 *         localStorage['yawagaeshi:endpoint'] = 'https://....workers.dev'
 *         localStorage['yawagaeshi:provider'] = 'remote'   ）
 * ========================================================================= */
(function (global) {
  'use strict';

  // 'mock'（既定・外部API不要） | 'remote'（自前API経由で Gemini）
  var REPLY_PROVIDER = 'mock';

  // 自前API(Cloudflare Worker)のURL。デプロイ後にここへ貼る。例:
  //   'https://yawagaeshi-api.example.workers.dev'
  var REPLY_ENDPOINT = '';

  // 利用回数制限の土台（将来：無料3回/日 など）。今は無制限。
  var DAILY_LIMIT = 0; // 0 = 制限なし

  // 実行時オーバーライド（localStorage）。コードを触らず切り替えられる。
  function provider() {
    try { return global.localStorage.getItem('yawagaeshi:provider') || REPLY_PROVIDER; }
    catch (e) { return REPLY_PROVIDER; }
  }
  function endpoint() {
    try { return global.localStorage.getItem('yawagaeshi:endpoint') || REPLY_ENDPOINT; }
    catch (e) { return REPLY_ENDPOINT; }
  }
  function useRemote() { return provider() === 'remote' && !!endpoint(); }

  // 将来 AI API に投げる想定のプロンプト雛形（mock では未使用）。
  var SYSTEM_PROMPT =
    'あなたは日本語のコミュニケーションに強い返信文作成アシスタントです。\n' +
    '目的：ユーザーが送信前に一呼吸置き、角が立たない返信文を作れるようにしてください。\n' +
    '条件：日本語で出力する／相手を責めない／不自然な敬語にしない／回りくどすぎない／' +
    'ユーザーの意図は変えない／必要以上に謝らない／返信案を3つ出す／それぞれトーンを変える／出力はJSON形式にする。';

  function buildUserPrompt(req) {
    return [
      '相手から来た文：\n' + (req.originalMessage || '(なし)'),
      'ユーザーが伝えたいこと：\n' + (req.userIntent || ''),
      '相手との関係：' + (req.relationship || '指定なし'),
      '使用チャネル：' + (req.channel || '指定なし'),
      '希望トーン：' + ((req.tones || []).join('、') || '指定なし'),
      '希望の長さ：' + (req.length || '普通')
    ].join('\n');
  }

  // =========================================================================
  // 公開API
  // =========================================================================
  /**
   * 返信案3つ＋送信前チェックを生成する。
   * @param {object} request ReplyRequest
   * @returns {Promise<{suggestions:Array, riskCheck:object}>}
   */
  function generateReplies(request) {
    if (useRemote()) return callRemote(request);
    // モック：体感のため、わずかな遅延を入れて「生成中」を見せる
    return delay(420).then(function () {
      return {
        suggestions: generateMockReplies(request),
        riskCheck: assessRisk(request)
      };
    });
  }

  /**
   * 1案だけ作り直す（「もっと丁寧に」「もっと短く」）。
   * 内部ではトーン/長さを足したリクエストで再生成し、同じラベルの案を返す。
   * @param {object} request
   * @param {string} label "やわらかめ"|"ちょうどいい"|"短め"
   * @param {string} mode  "polite"|"short"
   * @returns {Promise<{label,text,note}>}
   */
  function regenerate(request, label, mode) {
    var tweaked = cloneRequest(request);
    if (mode === 'polite') {
      tweaked.tones = uniq((tweaked.tones || []).concat(['丁寧に', 'やわらかく']));
      tweaked.length = '丁寧に長め';
    } else { // short
      tweaked.tones = uniq((tweaked.tones || []).concat(['短く']));
      tweaked.length = '短め';
    }
    // generateReplies 経由なので remote 有効時は自動で Gemini を使う
    return generateReplies(tweaked).then(function (res) {
      var list = res.suggestions || [];
      // 丁寧にはいちばん丁寧な案、短くはいちばん短い案の形にする(見出しの名前は変えない)
      var picked = list[mode === 'short' ? 2 : 0] || list[0];
      return {
        label: label,
        text: (picked && picked.text) || '',
        note: mode === 'polite' ? 'もう少し丁寧に整えました。' : '今回は少し短めに整えました。'
      };
    });
  }

  // =========================================================================
  // 自前API(Cloudflare Worker)呼び出し。失敗時はモックにフォールバック。
  // =========================================================================
  function callRemote(request) {
    function fallback() {
      return { suggestions: generateMockReplies(request), riskCheck: assessRisk(request) };
    }
    return fetch(endpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request: request })
    })
      .then(function (r) { if (!r.ok) throw new Error('bad status ' + r.status); return r.json(); })
      .then(function (data) {
        // 期待形でなければモックで補う
        if (!data || !Array.isArray(data.suggestions) || !data.suggestions.length) return fallback();
        return data;
      })
      .catch(function () {
        // ネットワーク不通・API未設定・プロバイダ障害でも体験を止めない
        return fallback();
      });
  }

  // =========================================================================
  // フェーズ1：モック生成
  // 入力（関係・チャネル・トーン・長さ・伝えたいこと）から3案を出し分ける。
  // 完全な高精度ではなく、「一連の体験が成立する」ことを優先。
  // =========================================================================
  function generateMockReplies(req) {
    var rel = req.relationship || 'その他';
    var ch = req.channel || 'その他';
    var tones = req.tones || [];
    var len = req.length || '普通';
    var orig = (req.originalMessage || '').trim();

    // 敬語レベル（keigo）は関係・チャネルで決める
    var patient = rel === '患者・ご家族';
    var formal = patient || rel === '取引先' || rel === '上司' || ch === 'メール';
    // あいさつ口調は「チャネル」基準：メール/取引先のみメール挨拶、
    // Slack/LINE/DM など社内チャットは「おつかれさまです。」が自然。
    var emailStyle = ch === 'メール' || rel === '取引先';
    var casual = (rel === '友人' || rel === '家族') && ch !== 'メール';
    var neutral = has(tones, '感情を抜く');

    var kind = primaryKind(tones);              // 'apology'|'decline'|'remind'|'plain'
    var body = composeBody(req.userIntent, kind, rel, casual);
    var lenBias = len === '短め' ? -1 : (len === '丁寧に長め' ? 1 : 0);

    var base = { soft: false, patient: patient, formal: formal, emailStyle: emailStyle, casual: casual, neutral: neutral, kind: kind, body: body, orig: orig, ch: ch };
    // 3つの案：やわらかめ / ちょうどいい / 短め
    var soft = buildVariant(assign({}, base, { rich: 2 + lenBias, soft: true }));
    var mid = buildVariant(assign({}, base, { rich: 1 + lenBias }));
    var shortV = buildVariant(assign({}, base, { rich: 0, terse: true }));

    return [
      { label: 'やわらかめ', text: soft, note: noteFor('soft', kind) },
      { label: 'ちょうどいい', text: mid, note: noteFor('mid', kind) },
      { label: '短め', text: shortV, note: noteFor('short', kind) }
    ];
  }

  // ---- 文の組み立て --------------------------------------------------------
  function buildVariant(o) {
    var rich = clamp(o.rich, 0, 3);
    var lines = [];

    // あいさつ
    if (!o.terse && rich >= 2) {
      var g = o.patient ? '' : greeting(o.emailStyle, o.casual);
      if (g) lines.push(g);
    }
    // 相手の文への受け止め（お礼など）
    if (o.orig && rich >= 1 && !o.casual) {
      var ack = o.patient && !o.neutral ? 'ご連絡いただきありがとうございます。' : acknowledge(o.kind, o.neutral);
      if (ack) lines.push(ack);
    }

    // 本文（クッション言葉＋伝えたいこと）
    var bodyLine = '';
    if (rich >= 1 && !o.neutral) {
      var cu = cushion(o.kind, o.soft, o.casual, o.body);
      if (cu) bodyLine += cu;
    }
    bodyLine += o.body;
    lines.push(bodyLine);

    // 丁寧に長め向けの一文
    if (rich >= 3) {
      var ex = extraLine(o.kind);
      if (ex) lines.push(ex);
    }

    // 結び
    lines.push(closing(o.kind, rich, o.casual, o.neutral));

    return lines.join('\n');
  }

  // メール/取引先のみメール挨拶。社内チャット(Slack/LINE/DM)は「おつかれさまです。」。
  function greeting(emailStyle, casual) {
    if (casual) return '';
    return emailStyle ? 'お世話になっております。' : 'おつかれさまです。';
  }

  function acknowledge(kind, neutral) {
    if (neutral) return '';
    if (kind === 'remind') return '';
    if (kind === 'apology') return 'ご連絡ありがとうございます。';
    return 'ご連絡ありがとうございます。';
  }

  function cushion(kind, soft, casual, body) {
    if (casual) {
      if (kind === 'apology') return 'ごめんね、';
      if (kind === 'decline') return 'ごめん、';
      if (kind === 'remind') return 'お手すきのときでいいんだけど、';
      return '';
    }
    if (kind === 'apology') return 'この度はご迷惑をおかけし、申し訳ありません。';
    if (kind === 'decline') return soft ? '大変申し訳ないのですが、' : '申し訳ありませんが、';
    if (kind === 'remind') return soft ? 'お忙しいところ恐れ入りますが、' : '恐れ入りますが、';
    // 「参加します」のような返事には付けない。お願いや、できない話のときだけ。
    return soft && /(ください|でしょうか|ません)。$/u.test(body) ? '恐れ入りますが、' : '';
  }

  function extraLine(kind) {
    if (kind === 'decline') return 'またの機会がございましたら、ぜひよろしくお願いいたします。';
    if (kind === 'apology') return '今後このようなことがないよう、十分に注意いたします。';
    if (kind === 'remind') return 'お手数をおかけしますが、何卒よろしくお願いいたします。';
    return 'ご不明な点がございましたら、お気軽にお知らせください。';
  }

  function closing(kind, rich, casual, neutral) {
    if (casual) {
      if (kind === 'apology') return 'ごめんね、よろしく！';
      if (kind === 'decline') return 'ごめん、また誘ってね！';
      return rich >= 1 ? 'よろしくね！' : 'よろしく！';
    }
    if (neutral) return rich >= 1 ? 'よろしくお願いいたします。' : 'よろしくお願いします。';
    if (kind === 'apology') return rich >= 2 ? '重ねてお詫び申し上げます。' : '申し訳ありませんでした。';
    if (kind === 'decline') return rich >= 2 ? '何卒ご理解いただけますと幸いです。' : 'よろしくお願いいたします。';
    if (kind === 'remind') return rich >= 1 ? 'ご確認のほど、よろしくお願いいたします。' : 'ご確認をお願いします。';
    return rich >= 1 ? 'どうぞよろしくお願いいたします。' : 'よろしくお願いします。';
  }

  // 句点や改行で1文ずつに分ける。かぎかっこの中に句点があるときは、引用を崩さないよう分けない。
  function sentences(text) {
    text = (text || '').trim();
    if (/「[^」]*[。！？!?][^」]*」/u.test(text)) return [text];
    return (text.match(/[^。！？!?\n]+[。！？!?]*[」』）)]*/gu) || []).map(function (x) { return x.replace(/\s+/g, ' ').trim(); })
      .filter(function (x) { return /[^。！？!?\s]/u.test(x); });
  }

  // 「伝えたいこと」を本文へ整える。最後の文だけ直すと、言い切りと「です・ます」が混ざるので、1文ずつ直す。
  function composeBody(intent, kind, rel, casual) {
    var parts = sentences(intent);
    var last = parts.pop();
    return parts.map(function (x) {
      return /[?？!！]$/u.test(x) ? x : politeTail(x.replace(/[。\s]+$/u, ''), kind) + '。';
    }).join('') + composeLast(last, kind, rel, casual);
  }

  // 最後の1文。メタ表現（〜と伝えたい 等）を取り除き、文末を整える。
  function composeLast(intent, kind, rel, casual) {
    var s = (intent || '').replace(/\s+/g, ' ').trim();
    if (!s) {
      if (kind === 'apology') return '先ほどの件、こちらの不手際でご迷惑をおかけしました。';
      if (kind === 'decline') return '今回は見送らせていただきます。';
      if (kind === 'remind') return '先日の件、その後いかがでしょうか。';
      return 'ご連絡いたします。';
    }
    s = s.replace(/[。.!！\s]+$/u, '');
    // 末尾の「返信する行為」を表すメタ表現だけを除去する（例：「〜と伝えたい」）。
    // 「確認したい」「知りたい」などは“内容そのもの”なので残し、politeTail でていねい化する。
    // 「断りたい」は「〜と断りたい」の形だけを削り、ほかは断りの言葉に置き換える（消すと意味がなくなる）。
    s = s.replace(/(、)?\s*(という旨を?|と)\s*(丁寧に|やんわり(と)?)?\s*(お断りしたい|断りたい)(です|と思います|と思う)?$/u, '');
    var friend = rel === '友人' || rel === '家族';
    var refuse = /(、)?\s*(丁寧に|やんわり(と)?)?\s*(お断りしたい|お断りをしたい|断りたい)(です|と思います|と思う)?$/u;
    if (refuse.test(s)) {
      var head = s.replace(refuse, '').replace(/[、\s]+$/u, '');
      var word = casual ? '遠慮しておくね' : friend ? '遠慮しておきます'
        : (rel === '患者・ご家族' || rel === '取引先') ? 'お断りいたします' : 'お断りさせてください';
      if (/を$/u.test(head) && friend) head = head.replace(/を$/u, 'は');
      if (!head) return (friend ? '今回は' : '') + word + '。';
      return head + (/(ので|から|ため)$/u.test(head) ? '、' : '') + word + '。';
    }
    var apologize = /\s*(丁寧に)?(謝りたい|詫びたい|お詫びしたい)(です|と思います|と思う)?$/u;
    var m = s.match(/^(.*?)を\s*(丁寧に)?(謝りたい|詫びたい|お詫びしたい)(です|と思います|と思う)?$/u);
    if (m && m[1]) {
      // 前にお詫びの言葉が付く型なら、「〜たことを謝りたい」は「〜ました」にする。付かない型では「お詫びいたします」を残す
      if (kind === 'apology' && /こと$/u.test(m[1])) {
        var said = politeTail(m[1].replace(/こと$/u, ''), kind);
        if (POLITE_END.test(said)) return said + '。';
      }
      return m[1] + (casual ? '、ごめんね。' : 'をお詫びいたします。');
    }
    if (/と\s*(丁寧に)?(謝りたい|詫びたい|お詫びしたい)/u.test(s)) s = s.replace(apologize, '').replace(/と$/u, '');
    // 「お礼を伝えたい」「日程の変更を伝えたい」は、削ると名詞だけが残るので、言い切りに直す
    var tell = s.match(/^(.*[^とて])を\s*(丁寧に)?(伝えたい|言いたい|連絡したい)(です|と思います|と思う)?$/u);
    if (tell && !/(こと|旨)$/u.test(tell[1])) {
      if (/(お礼|御礼|感謝)$/u.test(tell[1])) return tell[1] + (friend ? 'を言わせてください。' : 'を申し上げます。');
      return tell[1] + 'をお伝えします。';
    }
    s = s.replace(/(、)?\s*(という旨を?|旨を?|ことを|と|を)?\s*(伝えたい|返したい|返信したい|言いたい|話したい|連絡したい)(です|と思います|と思う)?$/u, '');
    s = s.replace(apologize, '');
    s = s.replace(/[。.\s]+$/u, '');
    if (!s) return 'ご連絡いたします。';
    // 文末の言い切り（辞書形）を、ていねいな「ます/です」調へ寄せる（安全な範囲のみ）
    s = politeTail(s, kind);
    // 文末を整える（句点で終わるように）
    return /[?？]$/u.test(s) ? s : s + '。';
  }

  var POLITE_END = /(です|ます|ました|でした|ません|ください|でしょうか|でしょう)(か|ね|よ)?$/u;

  // 直せずに言い切りのまま残った文（画面で、どの文かを知らせる）
  function plainSentences(req) {
    var rel = req.relationship || '';
    if ((rel === '友人' || rel === '家族') && req.channel !== 'メール') return [];
    var intent = (req.userIntent || '').trim();
    if (!intent) return [];
    return sentences(composeBody(intent, primaryKind(req.tones || []), rel, false)).filter(function (x) {
      return !POLITE_END.test(x.replace(/[。?？!！\s]+$/u, ''));
    });
  }
  function plainEnding(req) { return plainSentences(req).length > 0; }

  // 「〜ない」を「〜ません」にする。直せない形（少ない、もったいない など）は空を返す
  var A_TO_I = { 'か': 'き', 'が': 'ぎ', 'さ': 'し', 'た': 'ち', 'な': 'に', 'ば': 'び', 'ま': 'み', 'ら': 'り', 'わ': 'い' };
  function negative(s) {
    var stem = s.replace(/ない$/u, '');
    if (/(もったい|情け|くだら|きた)$/u.test(stem)) return '';
    if (/(急|防|繋|継|注|騒|泳)が$/u.test(stem)) return stem.slice(0, -1) + 'ぎません';
    if (/(しか|ほか|違い|問題|関係|必要|仕方|しかた|予定|異常|変わり|申し訳|差し支え|[がはもく])$/u.test(stem)) return stem + 'ありません';
    if (/[出来見寝得いきぎしじちにびみりえけげせぜてでねべめれ]$/u.test(stem)) return stem + 'ません';
    var a = A_TO_I[stem.slice(-1)];
    return a ? stem.slice(0, -1) + a + 'ません' : '';
  }

  // 規則どおりに直せる言い切りを「です・ます」にする。読み方が決まらない形（行った、読んだ、急いだ）は直さず、画面で知らせる
  var REGULAR = [
    [/(しかった|たかった|良かった|よかった)$/u, '$1です'],
    [/くださった$/u, 'くださいました'],
    [/([てで])きた$/u, '$1きました'],
    [/(て|んで)ある$/u, '$1あります'],
    [/([えけげせぜてでねべめれ]|起き|過ぎ|見|来|感じ|足り|借り|降り|応じ|信じ|閉じ|生じ|み)た$/u, '$1ました'],
    [/(終わ|変わ|分か|わか|送|戻|困|残|断|作|取|入|帰|決ま|始ま|集ま|止ま|回|承|かか|助か|見つか|くな)った$/u, '$1りました'],
    [/(もら|しま|使|違|会|合|払|言|扱|伺|買|手伝|願)った$/u, '$1いました'],
    [/(待|持|立|経)った$/u, '$1ちました'],
    [/(届|聞|着|書|続|驚|気づ|気付|いただ|頂|働|動|空|開|置|引|招|てお|でお)いた$/u, '$1きました'],
    [/(くださ|なさ|いらっしゃ|おっしゃ)る$/u, '$1います'],
    [/([てでがにへもはと]|から)くる$/u, '$1きます'],
    [/([一-龠々][えけげせぜてでねべめれ]|られ|され|くれ|かけ|つけ|あげ|まとめ|そろえ|あわせ|いれ|わけ|やめ|いただけ|もらえ|[さらた]せ)る$/u, '$1ます'],
    [/(起き|過ぎ|足り|借り|降り|感じ|応じ|信じ|閉じ|生じ|用い|み|[見出寝着得似経診観来居])る$/u, '$1ます'],
    [/([一-龠々かがさざただなばまやらわくぐすずつづぬふぶむゆおこごそぞとどのほぼもよろ])る$/u, '$1ります'],
    [/([一-龠々])す$/u, '$1します'],
    [/([一-龠々])む$/u, '$1みます'],
    [/([一-龠々])ぶ$/u, '$1びます'],
    [/([一-龠々]|もら|しま|うかが)う$/u, '$1います'],
    [/([待持立経打勝])つ$/u, '$1ちます'],
    [/(急|防|継)ぐ$/u, '$1ぎます'],
    [/(行|聞|届|書|働|着|動|開|置|続|引|省|歩|向|付|招|頂|除|いただ|気づ|[てで][おい])く$/u, '$1きます'],
    [/(大丈夫|未定|不明|不在|不要|満席|欠席|出席|休み|休診)$/u, '$1です'],
    [/(少な|危な|もったいな|情けな|ひど|つら|低|弱|強|深|浅|広|狭|古|若|暗|明る|辛|眠|寒|暑|熱|大き|小さ|うま|すご|きつ)い$/u, '$1いです']
  ];

  // よくある言い切りだけを控えめにていねい化する。該当しなければそのまま。
  function politeTail(s, kind) {
    // すでに「ました」「でした」で終わる文は、手を付けない（二重に直さない）。
    if (/(ました|でした)$/u.test(s)) return s;
    // 依頼・希望の言い切りは、相手に向けた言い方に直す。
    var requests = [
      [/せて(ほしい|欲しい|もらいたい|いただきたい)$/u, kind === 'decline' ? 'せていただきます' : 'せてください'],
      [/(て|で)(ほしい|欲しい|もらいたい|いただきたい)$/u, '$1いただけますでしょうか'],
      [/お願いしたい$/u, 'お願いいたします'],
      [/(確認|相談|共有)したい$/u, '$1させてください'],
      // 否定と過去は、形が決まっているものだけを直す
      [/(でき|いけ|られ|しれ|かね|え|け|れ|め|せ|べ|げ|て|し)ない$/u, '$1ません'],
      [/できなかった$/u, 'できませんでした'],
      [/(遅れ|忘れ|られ|でき|間違え|[^あ]し|てい|でい)た$/u, '$1ました'],
      [/だった$/u, 'でした'],
      [/(に|と)なった$/u, '$1なりました'],
      [/(が|は|も)あった$/u, '$1ありました'],
      [/かかった$/u, 'かかりました']
    ];
    for (var j = 0; j < requests.length; j++) {
      if (requests[j][0].test(s)) return s.replace(requests[j][0], requests[j][1]);
    }
    // すでにていねいな形は、そのまま返す。
    if (POLITE_END.test(s)) return s;
    if (/なかった$/u.test(s)) { var past = negative(s.replace(/なかった$/u, 'ない')); return past ? past + 'でした' : s + 'です'; }
    if (/ない$/u.test(s)) return negative(s) || s + 'です';
    var rules = [
      [/できる$/u, 'できます'],
      [/可能$/u, '可能です'],
      [/(無理|不可|困難|必要|予定)$/u, '$1です'],
      [/する$/u, 'します'],
      [/いる$/u, 'います'],
      [/なる$/u, 'なります'],
      [/かかる$/u, 'かかります'],
      [/([がはも])ある$/u, '$1あります'],
      [/(変わ|終わ|分か|わか)る$/u, '$1ります'],
      [/思う$/u, '思います'],
      // 「まだ」「読んだ」「急いだ」は「です」にしない
      [/([^んいま])だ$/u, '$1です']
    ];
    for (var i = 0; i < rules.length; i++) {
      if (rules[i][0].test(s)) return s.replace(rules[i][0], rules[i][1]);
    }
    for (var k = 0; k < REGULAR.length; k++) {
      if (REGULAR[k][0].test(s)) return s.replace(REGULAR[k][0], REGULAR[k][1]);
    }
    // 形容詞の言い切りは「です」を添える。「お支払い」などの名詞を避けるため、形の決まったものだけ。
    if (/(しい|たい|にくい|やすい|づらい|高い|遅い|早い|速い|近い|遠い|多い|良い|よい|いい|悪い|痛い|長い|短い|安い|重い|軽い)$/u.test(s)) return s + 'です';
    return s;
  }

  function noteFor(level, kind) {
    if (level === 'soft') {
      if (kind === 'decline') return 'お礼とお詫びを添えて、角を立てずに。';
      if (kind === 'apology') return 'まず謝意を、やわらかい言葉で。';
      if (kind === 'remind') return 'やわらかく、急かしすぎない催促。';
      return 'クッション言葉を添えて、やわらかい印象に。';
    }
    if (level === 'short') return '要点だけ、すっきり短く。';
    return 'ていねいさと簡潔さのバランス。';
  }

  // =========================================================================
  // 送信前チェック（冷たさ・圧・長さを 1〜3 で見積もる）
  // =========================================================================
  function assessRisk(req) {
    var tones = req.tones || [];
    var len = req.length || '普通';

    var coldness = 1, pressure = 1;
    if (has(tones, '短く')) coldness += 1;
    if (has(tones, 'きっぱり')) { coldness += 1; pressure += 1; }
    if (has(tones, '感情を抜く')) coldness += 1;
    if (has(tones, 'やわらかく')) coldness -= 1;
    if (has(tones, '丁寧に')) coldness -= 1;
    if (has(tones, '謝る')) { coldness -= 1; pressure -= 1; }
    if (has(tones, '催促')) pressure += 1;
    if (has(tones, '断る')) pressure += 1;

    var length = len === '短め' ? 1 : (len === '丁寧に長め' ? 3 : 2);

    coldness = clamp(coldness, 1, 3);
    pressure = clamp(pressure, 1, 3);

    return { coldness: coldness, pressure: pressure, length: length, comment: plainEnding(req) ? '言い切りのまま残した文があります。「です・ます」にするか確かめてください。' : riskComment(coldness, pressure, length) };
  }

  function riskComment(cold, press, len) {
    if (press >= 3) return '少し圧が強いかもしれません。一言そえると、印象がやわらぎます。';
    if (cold >= 3) return '少し冷たく見えるかもしれません。あいさつや気づかいを足すと安心です。';
    if (press >= 2) return '少し強く受け取られるかもしれません。送信前にもう一度確認しましょう。';
    if (len >= 3) return 'やや長めです。要点が伝わるか、ざっと読み返してみましょう。';
    if (cold <= 1 && press <= 1) return 'やわらかめの設定です。強い言葉が残っていないか、読み返してから送りましょう。';
    return '落ち着いた設定です。強い言葉が残っていないか、読み返してから送りましょう。';
  }

  // ---- 小物 ---------------------------------------------------------------
  function primaryKind(tones) {
    if (has(tones, '謝る')) return 'apology';
    if (has(tones, '断る')) return 'decline';
    if (has(tones, '催促')) return 'remind';
    return 'plain';
  }
  function has(arr, v) { return (arr || []).indexOf(v) >= 0; }
  function uniq(arr) { var o = []; arr.forEach(function (x) { if (o.indexOf(x) < 0) o.push(x); }); return o; }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function find(arr, fn) { for (var i = 0; i < arr.length; i++) if (fn(arr[i])) return arr[i]; return null; }
  function assign(target) {
    for (var i = 1; i < arguments.length; i++) {
      var s = arguments[i]; if (!s) continue;
      for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) target[k] = s[k];
    }
    return target;
  }
  function cloneRequest(r) {
    return {
      originalMessage: r.originalMessage, userIntent: r.userIntent, relationship: r.relationship,
      channel: r.channel, tones: (r.tones || []).slice(), length: r.length
    };
  }
  function delay(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  // ---- 公開 ---------------------------------------------------------------
  global.ReplyService = {
    get provider() { return provider(); },
    get endpoint() { return endpoint(); },
    get usingRemote() { return useRemote(); },
    dailyLimit: DAILY_LIMIT,
    generateReplies: generateReplies,
    regenerate: regenerate,
    assessRisk: assessRisk,
    plainEnding: plainEnding,
    plainSentences: plainSentences,
    // テスト/将来用に内部関数も公開
    _generateMockReplies: generateMockReplies,
    _buildUserPrompt: buildUserPrompt
  };
})(window);
