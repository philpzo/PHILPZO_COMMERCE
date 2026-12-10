import type { CategoryAttributeDefinitionDto } from '@philpzo/contracts';

export interface AttributeValidationIssue {
  field: string;
  issue: string;
}

export interface AttributeValidationResult {
  valid: boolean;
  errors: AttributeValidationIssue[];
}

function validateSingleValue(
  def: CategoryAttributeDefinitionDto,
  value: unknown,
  fieldPath: string,
): AttributeValidationIssue | null {
  if (value === undefined || value === null || value === '') {
    if (def.required) {
      return {
        field: fieldPath,
        issue: `Required attribute "${def.label}" (${def.key}) is missing`,
      };
    }
    return null;
  }

  switch (def.type) {
    case 'string':
      if (typeof value !== 'string' || value.trim().length === 0) {
        return { field: fieldPath, issue: `"${def.label}" must be a non-empty string` };
      }
      return null;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { field: fieldPath, issue: `"${def.label}" must be a finite number` };
      }
      return null;
    case 'boolean':
      if (typeof value !== 'boolean') {
        return { field: fieldPath, issue: `"${def.label}" must be a boolean` };
      }
      return null;
    case 'enum':
      if (typeof value !== 'string' || !def.enumValues?.includes(value)) {
        return {
          field: fieldPath,
          issue: `"${def.label}" must be one of: ${(def.enumValues ?? []).join(', ')}`,
        };
      }
      return null;
    default:
      return null;
  }
}

export function validateAttributesAgainstSchema(
  schemaDefs: CategoryAttributeDefinitionDto[],
  productAttributes: Record<string, unknown>,
  variants: Array<{ sku: string; attributes: Record<string, unknown> }>,
): AttributeValidationResult {
  const errors: AttributeValidationIssue[] = [];

  for (const def of schemaDefs) {
    if (def.level === 'product') {
      const issue = validateSingleValue(def, productAttributes[def.key], `attributes.${def.key}`);
      if (issue) {
        errors.push(issue);
      }
    } else if (def.level === 'variant') {
      variants.forEach((variant, idx) => {
        const issue = validateSingleValue(
          def,
          variant.attributes[def.key],
          `variants[${idx}].attributes.${def.key}`,
        );
        if (issue) {
          errors.push(issue);
        }
      });
    }
  }

  return { valid: errors.length === 0, errors };
}
