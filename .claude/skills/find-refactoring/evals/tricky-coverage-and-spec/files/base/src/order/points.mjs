export function calcPoints(amount, member) {
  const premium = member.rank === "gold";
  return Math.floor(amount * (premium ? 0.05 : 0.01));
}
