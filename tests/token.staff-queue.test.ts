import { describe, it, expect } from 'vitest';
import { TokenModel } from '../src/modules/token/token.model.js';

describe('S2-05 TokenModel staff queue indexes', () => {
  it('defines partial unique index on (tenant_id, branch_id, staff_id) for called and in_service', () => {
    const indexes = TokenModel.schema.indexes();
    const staffIndex = indexes.find(([fields]) => {
      const keys = Object.keys(fields);
      return (
        keys.length === 3 &&
        fields['tenant_id'] === 1 &&
        fields['branch_id'] === 1 &&
        fields['staff_id'] === 1
      );
    });

    expect(staffIndex).toBeDefined();
    expect(staffIndex?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: {
        status: { $in: ['called', 'in_service'] },
      },
    });
  });
});
