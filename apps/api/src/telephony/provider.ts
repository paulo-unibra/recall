export interface ProvisionedLine {
  provider: string;
  providerRef: string;
  displayName: string;
  areaCode: string;
}
export interface TelephonyProvider {
  availableAreaCodes(): readonly string[];
  provision(areaCode: string): Promise<ProvisionedLine>;
}
