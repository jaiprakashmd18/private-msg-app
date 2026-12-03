import "server-only";

export function razorpayPrice() {
  const configured = Number(process.env.RAZORPAY_AMOUNT ?? 39900);
  const amount = Number.isSafeInteger(configured) && configured >= 100 ? configured : 39900;
  const configuredCurrency = (process.env.RAZORPAY_CURRENCY || "INR").trim().toUpperCase();
  const currency = /^[A-Z]{3}$/.test(configuredCurrency) ? configuredCurrency : "INR";
  return { amount, currency };
}

export function razorpayPriceLabel(): string {
  const { amount, currency } = razorpayPrice();
  const formatter = new Intl.NumberFormat("en-IN", { style: "currency", currency });
  return formatter.format(amount / 10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 2));
}
