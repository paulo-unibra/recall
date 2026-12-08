export interface ProvisionedLine {
  provider: string;
  providerRef: string;
  displayName: string;
  areaCode: string;
}
export interface TelephonyProvider {
  availableAreaCodes(): readonly string[];
  provision(areaCode: string): Promise<ProvisionedLine>;
  /** Returns a line to the carrier. Must be idempotent. */
  release(providerRef: string): Promise<void>;
}
