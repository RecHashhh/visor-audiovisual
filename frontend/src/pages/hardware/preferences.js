import { DEFAULT_GROUP_COMPANIES, DEFAULT_CONSORTIA, DEFAULT_COMPANY_ALIASES } from './companies.mjs';
import { DEFAULT_EXCLUDED, HARDWARE_TYPES } from './metrics.js';
import { DEFAULT_PRICES } from './licensePrices.js';

export function hardwareSettings(value) {
  return {
    features: { personalCards: value?.features?.personalCards === true },
    excludedPositions: value?.excludedPositions ?? DEFAULT_EXCLUDED,
    groupCompanies: value?.groupCompanies ?? DEFAULT_GROUP_COMPANIES,
    licensePrices: { ...DEFAULT_PRICES, ...value?.licensePrices },
    consortia: value?.consortia ?? DEFAULT_CONSORTIA,
    companyAliases: value?.companyAliases ?? DEFAULT_COMPANY_ALIASES,
    equipmentCompanies: value?.equipmentCompanies ?? [],
    invoiceCompanies: Array.isArray(value?.invoiceCompanies) ? value.invoiceCompanies : [],
    equipmentTypes: Array.isArray(value?.equipmentTypes) && value.equipmentTypes.length ? value.equipmentTypes : HARDWARE_TYPES,
  };
}

export const hardwareViews = value => Array.isArray(value?.views) ? value.views : [];
