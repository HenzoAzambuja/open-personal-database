export function greetingForHour(hour: number): string {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized < 12) return "Bom dia";
  if (normalized < 18) return "Boa tarde";
  return "Boa noite";
}
