async function submitPublicRequest(form, result) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  result.style.display = 'none';
  result.classList.remove('error');
  try {
    const body = Object.fromEntries(new FormData(form).entries());
    body.confirmed = body.confirmed === 'on';
    const response = await fetch('/api/public-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      let message = '요청을 접수하지 못했습니다. 입력 내용을 확인해주세요.';
      try {
        const error = await response.json();
        const publicCode = typeof error.code === 'string' && /^[A-Z][A-Z0-9_]{2,63}$/.test(error.code);
        if (publicCode && typeof error.message === 'string' && error.message.length <= 160) {
          message = error.message;
        }
      } catch (_) { /* use fallback */ }
      throw new Error(message);
    }
    const data = await response.json();
    form.reset();
    result.textContent = `요청이 접수되었습니다. 요청번호: ${data.requestId}`;
    result.style.display = 'block';
  } catch (error) {
    result.textContent = error instanceof Error && error.message
      ? error.message
      : '네트워크 연결을 확인하고 다시 시도해주세요.';
    result.classList.add('error');
    result.style.display = 'block';
  } finally {
    button.disabled = false;
  }
}

document.querySelectorAll('[data-public-request-form]').forEach((form) => {
  const result = form.parentElement.querySelector('[data-form-result]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void submitPublicRequest(form, result);
  });
});
