function firstString(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function answerEmail(answers) {
  if (!Array.isArray(answers)) return "";
  for (const item of answers) {
    const question = String(item?.question || item?.label || "").toLowerCase();
    const answer = firstString(item?.answer, item?.value);
    if (answer.includes("@") && (!question || question.includes("email"))) return answer;
  }
  return "";
}

export function parsePurchasePayload(raw) {
  const body = raw && typeof raw === "object" ? raw : {};
  const nested = body.data && typeof body.data === "object" ? body.data : {};
  const booking = body.booking && typeof body.booking === "object" ? body.booking : {};
  const service = body.service || nested.service || booking.service || {};

  const email = firstString(
    body.consumer_email,
    body.consumerEmail,
    body.email,
    body.buyer_email,
    body.buyerEmail,
    body.customer_email,
    nested.consumer_email,
    nested.email,
    booking.consumer_email,
    booking.email,
    answerEmail(body.answers_json || body.answers || nested.answers_json)
  ).toLowerCase();

  const bookingId = firstString(
    body.id,
    body.booking_id,
    body.bookingId,
    body.order_id,
    body.orderId,
    body.payment_id,
    nested.id,
    booking.id
  );

  return {
    email,
    emailRaw: firstString(
      body.consumer_email,
      body.consumerEmail,
      body.email,
      body.buyer_email,
      body.buyerEmail,
      body.customer_email,
      nested.consumer_email,
      nested.email,
      booking.consumer_email,
      booking.email,
      answerEmail(body.answers_json || body.answers || nested.answers_json)
    ),
    bookingId: String(bookingId).replace(/\//g, "_"),
    title: firstString(service.title, body.service_title, body.title, nested.title),
    serviceId: firstString(service.id, body.service_id, nested.service_id),
    price: Number(body.price ?? body.amount ?? nested.price ?? service.charge ?? 0),
    plan: firstString(body.plan, nested.plan)
  };
}
