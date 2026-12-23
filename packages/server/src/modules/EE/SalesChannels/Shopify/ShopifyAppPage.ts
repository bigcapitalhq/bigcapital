/** Renders the small App Bridge pairing screen without loading the accounting SPA or a Bigcapital session. */
export function shopifyAppPage(clientId: string, nonce: string) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="shopify-api-key" content="${clientId}">
  <title>Connect Bigcapital</title>
  <script src="https://cdn.shopify.com/shopifycloud/app-bridge.js"></script>
  <style nonce="${nonce}">
    body { font: 15px/1.5 system-ui,sans-serif; color: #242a30; background: #f5f6f7; margin: 0; }
    main { max-width: 460px; margin: 6vh auto; padding: 28px; background: white; border-radius: 14px; box-shadow: 0 1px 4px #151c2420; }
    h1 { font-size: 22px; line-height: 1.2; margin: 0 0 12px; }
    input, button { display:block; border: 1px solid #aeb5bc; border-radius: 7px; font: inherit; padding: 9px 14px; margin-top: 8px; }
    input { width: 12ch; text-transform: uppercase; letter-spacing: .16em; font-size: 19px; }
    button { margin-top: 20px; color:white; background: #25292d; border-color: #25292d; cursor: pointer; }
    button:disabled { opacity: .55; cursor: wait; }
    [role="alert"] { color: #a62b23; }
    strong { overflow-wrap: anywhere; }
  </style>
</head>
<body>
  <main>
    <h1>Connect Bigcapital</h1>
    <p id="message" role="status">Checking your Shopify session…</p>
    <form id="pair" hidden>
      <div id="entry">
        <label for="code">Pairing code from Bigcapital</label>
        <input id="code" required maxlength="8" pattern="[A-Za-z0-9]{8}" autocomplete="off" spellcheck="false" />
      </div>
      <div id="review" hidden>
        <p>Store<br><strong id="shop"></strong></p>
        <p>Bigcapital workspace<br><strong id="workspace"></strong><br><span id="organization"></span></p>
        <p>Approve only if you generated this code in this workspace. Bigcapital will be able to read your orders, payments and refunds.</p>
      </div>
      <button type="submit" id="action">Check workspace</button>
    </form>
    <p id="error" role="alert"></p>
  </main>
  <script nonce="${nonce}">
    const form = document.getElementById('pair');
    const action = document.getElementById('action');
    const code = document.getElementById('code');
    const message = document.getElementById('message');
    const error = document.getElementById('error');
    let reviewedCode = '';

    /** Authenticate each step with a fresh Shopify ID token. */
    async function send(step, body) {
      const token = await window.shopify.idToken();
      const path = location.pathname.replace(/\\/$/, '') + '/' + step;
      const response = await fetch(path, {
        method: 'POST', redirect: 'error', credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : 'Check the code and try again.');
      return data;
    }

    /** Keep the pairing form hidden until Shopify authenticates the owner session. */
    async function start() {
      try {
        await send('session', {});
        message.textContent = 'Open Sales channels in Bigcapital and choose Connect Shopify to get your code. Only the store owner can approve.';
        form.hidden = false;
      } catch {
        message.textContent = 'Open Bigcapital from Shopify Admin to connect this store.';
      }
    }

    /** Show the verified destination before any long-lived access is granted. */
    async function advance(event) {
      event.preventDefault();
      action.disabled = true;
      error.textContent = '';
      try {
        if (!reviewedCode) {
          const submitted = code.value.toUpperCase();
          const result = await send('inspect', { code: submitted });
          for (const field of ['shop', 'workspace', 'organization'])
            document.getElementById(field).textContent = result[field];
          reviewedCode = submitted;
          document.getElementById('entry').hidden = true;
          code.disabled = true;
          document.getElementById('review').hidden = false;
          message.textContent = 'Check the store and workspace before approving.';
          action.textContent = 'Approve read access';
        } else {
          await send('approve', { code: reviewedCode });
          form.hidden = true;
          code.value = reviewedCode = '';
          message.textContent = 'Approved. Return to Bigcapital to verify the shop and finish connecting.';
        }
      } catch (failure) {
        error.textContent = failure.message || 'Reopen the app and try again.';
      } finally {
        action.disabled = false;
      }
    }
    form.addEventListener('submit', advance);
    start();
  </script>
</body>
</html>`;
}
