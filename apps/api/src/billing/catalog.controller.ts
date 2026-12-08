import { Controller, Get, Header, Inject } from '@nestjs/common';
import { Database } from '../database';

export const PUBLIC_PLANS_ROUTE = 'catalog/plans';

@Controller(PUBLIC_PLANS_ROUTE)
export class CatalogController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Get()
  @Header('Access-Control-Allow-Origin', '*')
  @Header('Cache-Control', 'no-store')
  plans() {
    return this.db.plan.findMany({
      where: { published: true, displayOrder: { not: null } },
      orderBy: { displayOrder: 'asc' },
      select: { id: true, name: true, description: true, monthlyCents: true, maxChips: true },
    });
  }
}
