// PCOC v1.9.0 - MSAL.js v5 redirect bridge, diagnostic-only patch.
// No auth codes, URL fragments, tokens, credentials or full errors are displayed.
import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge';

function showBridgeFailure(error) {
  const raw = error?.errorCode || error?.code || error?.name || 'bridge_error';
  const safeCode = String(raw).replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 80) || 'bridge_error';

  const heading = document.createElement('h2');
  heading.textContent = 'PCOC 登入回呼尚未完成';

  const info = document.createElement('p');
  info.textContent = '請從 PCOC 主網頁點「Microsoft 365 登入」，不要直接開啟 redirect.html。若已經從主頁登入，請記下下列錯誤代碼。';

  const detail = document.createElement('p');
  detail.textContent = `錯誤代碼：${safeCode}`;

  const back = document.createElement('a');
  back.href = new URL('./', window.location.href).href;
  back.textContent = '返回 PCOC 主網頁';

  document.body.replaceChildren(heading, info, detail, back);
  console.warn('PCOC redirect bridge error code:', safeCode);
}

broadcastResponseToMainFrame().catch(showBridgeFailure);
