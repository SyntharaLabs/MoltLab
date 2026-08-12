export const AGI_POST_LAUNCH_SUPPLY = 500_000_000;

export function tokenAmountToUiNumber(rawAmount, decimals) {
  if (typeof rawAmount !== "bigint") throw new TypeError("rawAmount must be a bigint");
  if (!Number.isInteger(decimals) || decimals < 0) throw new RangeError("invalid decimals");
  const scale = 10n ** BigInt(decimals);
  const whole = rawAmount / scale;
  const fraction = rawAmount % scale;
  return Number(whole) + Number(fraction) / (10 ** decimals);
}

export function globalAgiBurnsFromSupply(
  currentSupplyRaw,
  decimals,
  postLaunchSupply = AGI_POST_LAUNCH_SUPPLY,
) {
  const burned = postLaunchSupply - tokenAmountToUiNumber(currentSupplyRaw, decimals);
  if (!Number.isFinite(burned) || burned < 0) {
    throw new Error("invalid AGI supply delta");
  }
  return burned;
}

export function resolveGlobalX1xMinted({
  programMintedRaw,
  mintSupplyRaw,
  decimals,
}) {
  const hasProgramTotal = typeof programMintedRaw === "bigint";
  const hasSupply = typeof mintSupplyRaw === "bigint";
  if (!hasProgramTotal && !hasSupply) throw new Error("X1X totals unavailable");

  const minted = tokenAmountToUiNumber(
    hasProgramTotal ? programMintedRaw : mintSupplyRaw,
    decimals,
  );
  const supply = hasSupply ? tokenAmountToUiNumber(mintSupplyRaw, decimals) : null;

  return {
    minted,
    supply,
    consistent: hasProgramTotal && hasSupply ? programMintedRaw === mintSupplyRaw : null,
  };
}
