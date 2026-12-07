export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const nice = (s: string) => parse(s).toLocaleDateString(undefined, { day: "numeric", month: "short" });
export const fmt = (n: number) => (Math.round(n * 100) / 100).toString();
/** Fixed at load, like the original app. */
export const today = ymd(new Date());
