export function parseQuantity(value: string): number {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return 0;

  const fractionMap: Record<string, number> = {
    "¼": 0.25,
    "½": 0.5,
    "¾": 0.75,
  };
  if (fractionMap[normalized]) return fractionMap[normalized];

  if (/^\d+\s+[¼½¾]$/.test(normalized)) {
    const [whole, fraction] = normalized.split(/\s+/);
    return Number(whole) + (fractionMap[fraction] ?? 0);
  }

  if (/^\d+[¼½¾]$/.test(normalized)) {
    const whole = normalized.slice(0, -1);
    const fraction = normalized.slice(-1);
    return Number(whole) + (fractionMap[fraction] ?? 0);
  }

  if (/^\d+\s*\/\s*\d+$/.test(normalized)) {
    const [numerator, denominator] = normalized
      .split("/")
      .map((part) => Number(part.trim()));
    return denominator === 0 ? 0 : numerator / denominator;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function quantityAction(quantity: number, minimum: number | null) {
  if (minimum !== null && quantity < minimum) return "Pedir";
  if (quantity === 0) return "Pedir";
  return "Igual";
}
