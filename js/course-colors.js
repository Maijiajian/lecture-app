export const COURSE_COLORS = {
  rose: { name: '玫红', light: '#f0648a', bg: 'linear-gradient(135deg, #f0648a, #d6456c)' },
  blue: { name: '科技蓝', light: '#4f8ef7', bg: 'linear-gradient(135deg, #4f8ef7, #2f6fe4)' },
  violet: { name: '星云紫', light: '#9b7bf7', bg: 'linear-gradient(135deg, #9b7bf7, #7a5cf0)' },
  amber: { name: '琥珀', light: '#e0b56d', bg: 'linear-gradient(135deg, #e0b56d, #c9974a)' },
  cyan: { name: '青蓝', light: '#22d3ee', bg: 'linear-gradient(135deg, #22d3ee, #0e8fb0)' },
  green: { name: '薄荷', light: '#34d399', bg: 'linear-gradient(135deg, #34d399, #0f9f7a)' },
  indigo: { name: '靛蓝', light: '#818cf8', bg: 'linear-gradient(135deg, #818cf8, #5661e8)' },
  orange: { name: '暖橙', light: '#fb923c', bg: 'linear-gradient(135deg, #fb923c, #e0701f)' },
};

export const COURSE_COLOR_KEYS = Object.keys(COURSE_COLORS);

export function courseColor(key) {
  return COURSE_COLORS[key] || COURSE_COLORS.blue;
}
