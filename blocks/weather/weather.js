const WEATHER_API = 'http://127.0.0.1:7676/weather';

export default async function decorate(block) {
  block.textContent = '';
  const h2 = document.createElement('h2');
  const strong = document.createElement('strong');
  h2.append(strong);
  block.append(h2);

  try {
    const resp = await fetch(WEATHER_API);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const type = resp.headers.get('content-type') || '';
    let text;
    if (type.includes('json')) {
      const data = await resp.json();
      text = typeof data === 'string' ? data : JSON.stringify(data);
    } else {
      text = await resp.text();
    }
    strong.textContent = text.trim();
  } catch (e) {
    strong.textContent = 'Weather unavailable';
  }
}
