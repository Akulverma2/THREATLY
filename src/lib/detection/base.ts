export type Classification = "SAFE" | "SUSPICIOUS" | "MALICIOUS";

// ─── Risk Score Bands & Verdicts ──────────────────────────────────────────────
export interface RiskBands {
  safe: number;    // score < lowThreshold
  suspicious: number;  // lowThreshold <= score < highThreshold
  malicious: number;   // score >= highThreshold
}

export const DEFAULT_RISK_BANDS: RiskBands = {
  safe: 25,
  suspicious: 75,
  malicious: 75,
};

// ── Structured Reason Codes ──────────────────────────────────────────────────
export type ReasonCode =
  | "URL_TOO_LONG"
  | "PRIVATE_IP_SSRF"
  | "PUNYCODE_HOMOGRAPH"
  | "SHORTENER_MASKS_DEST"
  | "BASE64_OBfuscated_DEST"
  | "OPEN_REDIRECT_VECTOR"
  | "CMS_EXPLOIT_KNOWN"
  | "SUSPICIOUS_TLD"
  | "BRAND_TYPOSQUATTING"
  | "DOMAIN_ENTROPY_DGA"
  | "HYPHEN_STUFFING"
  | "PHISHING_KEYWORDS"
  | "CREDENTIAL_HARVESTING_PATH"
  | "MISSING_PAYEE_ID"
  | "MALFORMED_PAYEE_ID"
  | "INVALID_AMOUNT"
  | "NON_INR_CURRENCY"
  | "PHISHING_KEYWORDS_PAYEE"
  | "SCRIPT_INJECTION"
  | "EMBEDDED_URL_IN_UPI"
  | "NEWLY_REGISTERED_DOMAIN"
  | "NXDOMAIN_DOMAIN"
  | "OTP_REQUEST"
  | "LOTTERY_SCAM"
  | "URGENCY_LANGUAGE"
  | "CREDENTIAL_HARVESTING"
  | "BRAND_IMPERSONATION"
  | "RISKY_ATTACHMENT"
  | "LINK_TEXT_MISMATCH"
  | "INVALID_SENDER"
  | "DISPLAY_NAME_SPOOF"
  | "REPLY_TO_MISMATCH"
  | "SPF_FAIL"
  | "DKIM_FAIL"
  | "DMARC_FAIL"
  | "URGENT_SUBJECT"
  | "CREDENTIAL_SUBJECT"
  | "OTP_BODY_REQUEST"
  | "PRIZE_LOTTERY_BODY"
  | "FAKE_INVOICE_BODY"
  | "DELIVERY_SCAM_BODY"
  | "URGENCY_BODY"
  | "NOREPLY_URGENT";

export interface Indicator {
  name: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  description: string;
  code: ReasonCode;
}

export interface DetectionResult {
  scanId?: string;
  scanType?: string;
  verdict: Classification;
  classification: Classification;
  riskScore: number;
  confidence: number;
  confidenceLevel: "LOW" | "MEDIUM" | "HIGH";
  threatCategory: string | null;
  indicators: Indicator[];
  reasons: string[];
  detectedIndicators: string[];
  detailedExplanations: string[];
  extractedUrls: string[];
  domainInfo: Record<string, unknown> | null;
  checksPerformed: string[];
  checksUnavailable: string[];
  threatIntelSources: string[];
  recommendedAction: string;
  timestamp: string;
  domainAge?: string | null;
  domainReputation?: string | null;
  redirectChain?: string[];
  suspiciousIndicators?: string[];
  /** Present only when the QR payload is a UPI payment URI */
  upiInfo?: UpiPaymentInfo | null;
}

// ── Classification Logic ───────────────────────────────────────────────────────

/**
 * Classify a risk score into SAFE/SUSPICIOUS/MALICIOUS using configurable bands.
 * @param score The numeric risk score (0-100)
 * @param bands Optional risk bands; defaults to 25/75 thresholds
 * @returns The classification
 */
export function classifyScore(score: number, bands?: Partial<RiskBands>): Classification {
  const b = { ...DEFAULT_RISK_BANDS, ...bands };
  if (score >= b.malicious) return "MALICIOUS";
  if (score >= b.suspicious) return "SUSPICIOUS";
  return "SAFE";
}

/**
 * Return the recommended action for a given classification.
 */
export function recommendedAction(c: Classification): string {
  if (c === "MALICIOUS") return "Do not interact. Block and report to your security team.";
  if (c === "SUSPICIOUS") return "Proceed with caution. Verify the source through an independent channel.";
  return "No action required, but stay vigilant.";
}

/**
 * Clamp a number to [min, max] range, rounded to nearest integer.
 */
export function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Determine confidence level from confidence ratio (0-1).
 */
export function confidenceLevel(c: number): "LOW" | "MEDIUM" | "HIGH" {
  if (c >= 0.75) return "HIGH";
  if (c >= 0.45) return "MEDIUM";
  return "LOW";
}

/**
 * Create a DetectionResult from partial data, filling in defaults.
 */
export function makeResult(partial: Partial<DetectionResult> & { riskScore: number; classification: Classification }): DetectionResult {
  const score = partial.riskScore;
  const conf = partial.confidence ?? Math.min(1, 0.4 + score / 200);
  return {
    verdict: partial.classification,
    classification: partial.classification,
    riskScore: score,
    confidence: conf,
    confidenceLevel: confidenceLevel(conf),
    threatCategory: partial.threatCategory ?? null,
    indicators: partial.indicators ?? [],
    reasons: partial.reasons ?? [],
    detectedIndicators: partial.detectedIndicators ?? (partial.reasons ?? []),
    detailedExplanations: partial.detailedExplanations ?? (partial.reasons ?? []),
    extractedUrls: partial.extractedUrls ?? [],
    domainInfo: partial.domainInfo ?? null,
    checksPerformed: partial.checksPerformed ?? [],
    checksUnavailable: partial.checksUnavailable ?? [],
    threatIntelSources: partial.threatIntelSources ?? [],
    recommendedAction: partial.recommendedAction ?? recommendedAction(partial.classification),
    timestamp: new Date().toISOString(),
    domainAge: partial.domainAge ?? null,
    domainReputation: partial.domainReputation ?? null,
    redirectChain: partial.redirectChain ?? [],
    suspiciousIndicators: partial.suspiciousIndicators ?? [],
    upiInfo: partial.upiInfo ?? null,
  };
}