(() => {
  'use strict';
  // The project URL and publishable key are already public in assets/cloud.js.
  // This anonymous endpoint accepts feedback only; it cannot retrieve messages.
  const ENDPOINT = 'https://vxgvwjczfpzpzvheynru.supabase.co/rest/v1/rpc/submit_oxford_feedback';
  const PUBLISHABLE_KEY = 'sb_publishable_psapz87RbOU75H2RPKk3mA_09nOhsyz';
  const get = id => document.getElementById(id);
  const form = get('feedbackForm');
  if (!form) return;
  const category = get('feedbackCategory'), errorWrap = get('feedbackErrorWrap'), errorType = get('feedbackErrorType');
  const message = get('feedbackMessage'), count = get('feedbackCount'), submit = get('feedbackSubmit');
  const status = get('feedbackStatus');
  let busy = false, cooldown = false, retry = null;
  const setStatus = (text, kind = '') => { status.textContent = text; status.dataset.kind = kind; };
  const updateError = () => {
    const show = category.value === 'error';
    errorWrap.hidden = !show;
    errorType.disabled = !show;
    errorType.required = show;
    if (!show) errorType.value = '';
  };
  const updateCount = () => { count.textContent = message.value.length + ' / 2000'; };
  category.addEventListener('change', updateError);
  message.addEventListener('input', () => { message.setCustomValidity(''); updateCount(); });
  updateError(); updateCount();
  submit.disabled = false;

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || cooldown || !form.reportValidity()) return;
    const feedback = message.value.trim();
    if (!feedback) { message.setCustomValidity('Please enter your feedback / 请输入留言'); message.reportValidity(); return; }
    const data = {
      p_category: category.value,
      p_error_type: errorType.disabled ? '' : errorType.value,
      p_word: get('feedbackWord').value.trim(),
      p_name: get('feedbackName').value.trim(),
      p_email: get('feedbackEmail').value.trim(),
      p_message: feedback,
      p_website: get('feedbackWebsite').value.trim()
    };
    if (data.p_website) { setStatus('Please leave the extra field empty and retry. / 请重试。', 'error'); return; }
    const signature = JSON.stringify(data);
    if (!retry || retry.signature !== signature) {
      if (!globalThis.crypto?.randomUUID) { setStatus('Please open the secure website (HTTPS) and try again. / 请通过安全网址访问后重试。', 'error'); return; }
      retry = { signature, id: crypto.randomUUID() };
    }
    busy = true; submit.disabled = true;
    setStatus('Sending… / 正在提交…');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ p_id: retry.id, ...data }),
        signal: controller.signal
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const result = await response.json();
      if (result === 'rate_limited') {
        setStatus('Too many submissions. Please try again later. / 留言较多，请稍后重试。', 'error');
        return;
      }
      if (result !== 'received') {
        setStatus('Please check your feedback and try again. / 请检查填写内容后重试。', 'error');
        return;
      }
      retry = null;
      // Do not erase a new draft if the writer edited fields while the request was in flight.
      const current = JSON.stringify({
        p_category: category.value, p_error_type: errorType.disabled ? '' : errorType.value,
        p_word: get('feedbackWord').value.trim(), p_name: get('feedbackName').value.trim(),
        p_email: get('feedbackEmail').value.trim(), p_message: message.value.trim(),
        p_website: get('feedbackWebsite').value.trim()
      });
      if (current === signature) { form.reset(); updateError(); updateCount(); }
      setStatus('Thank you! Your feedback has been received. / 感谢您的反馈，已成功提交！', 'success');
      cooldown = true;
      setTimeout(() => { cooldown = false; submit.disabled = busy; }, 10000);
    } catch {
      setStatus('We could not confirm receipt. Your text is still here; please try again. / 暂未确认收到留言，内容已保留，请重试。', 'error');
    } finally {
      clearTimeout(timer); busy = false; submit.disabled = cooldown;
    }
  });
})();
