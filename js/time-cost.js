// Homepage time calculator. It works out, in the browser, how much time one
// repeated manual task takes. Nothing is sent: the analytics event only fires
// when the visitor has allowed tags (site.js creates dataLayer only then), and
// it carries no figures.
export const WORKDAY_HOURS = 7.4;

export function timeCost(times, minutes) {
  const month = times * minutes / 60;
  return { month, days: month * 12 / WORKDAY_HOURS, minute: times * 12 / 60 };
}

export function formatHours(value, language) {
  const digits = value > 0 && value < 10 ? 1 : 0;
  return new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(value);
}

export function enhanceTimeCost(form) {
  const language = document.documentElement.lang || 'en';
  const whole = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const show = name => form.querySelector(`[data-time-cost-show="${name}"]`);
  const result = name => form.querySelector(`[data-time-cost-result="${name}"]`);
  let reported = false;

  const update = () => {
    const times = Number(form.elements.count.value);
    const minutes = Number(form.elements.minutes.value);
    const cost = timeCost(times, minutes);
    show('count').value = whole.format(times);
    show('minutes').value = whole.format(minutes);
    for (const name of ['month', 'days', 'minute']) result(name).value = formatHours(cost[name], language);
  };

  form.addEventListener('input', () => {
    update();
    if (!reported && Array.isArray(window.dataLayer)) {
      reported = true;
      window.dataLayer.push({ event: 'time_calculator_used' });
    }
  });
  form.addEventListener('submit', event => event.preventDefault());
  update();
}

const form = typeof document === 'undefined' ? null : document.querySelector('[data-time-cost]');
if (form) enhanceTimeCost(form);
