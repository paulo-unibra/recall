import { randomUUID } from 'node:crypto';
import { TelephonyProvider, ProvisionedLine } from './provider';

export class MockProvider implements TelephonyProvider {
  availableAreaCodes() { return ['11', '21', '31', '41', '51', '61', '71', '81', '85'] as const; }
  async provision(areaCode: string): Promise<ProvisionedLine> {
    if (!this.availableAreaCodes().some(code => code === areaCode)) {
      throw new Error('DDD indisponível na demonstração');
    }
    const id = randomUUID();
    return { provider: 'mock', providerRef: id, displayName: `DEMO-${areaCode}-${id}`, areaCode };
  }
  async release(_providerRef: string): Promise<void> {}
}
