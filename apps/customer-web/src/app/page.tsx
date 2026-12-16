import React from 'react';
import { HomeShowcaseClient } from '../components/HomeShowcaseClient';
import { DEMO_CATEGORIES, DEMO_PRODUCTS } from '../lib/demo/demo-data';

export default function CustomerHomePage() {
  return (
    <HomeShowcaseClient
      categories={DEMO_CATEGORIES}
      products={DEMO_PRODUCTS}
      apiError={null}
    />
  );
}
