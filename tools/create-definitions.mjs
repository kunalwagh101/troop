#!/usr/bin/env node
/**
 * create-definitions.mjs
 * ----------------------------------------------------------------------------
 * Creates the metafield and metaobject definitions in shopify/definitions.json
 * against a store, through the Admin GraphQL API.
 *
 * Clicking twenty-odd field definitions into the admin by hand is slow, easy to
 * get subtly wrong, and impossible to review. This makes the data model part of
 * the repo: the definitions are diffable, and setting up a second store is one
 * command rather than an afternoon.
 *
 * Usage:
 *   SHOPIFY_STORE=your-store.myshopify.com \
 *   SHOPIFY_ADMIN_TOKEN=shpat_xxx \
 *   node tools/create-definitions.mjs [--dry-run]
 *
 * The token needs write_metaobject_definitions and write_metafield_definitions.
 * Create it under Settings > Apps and sales channels > Develop apps.
 *
 * Safe to re-run: definitions that already exist are reported and skipped
 * rather than erroring, so this can be used to top up a partially set up store.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const API_VERSION = '2025-01';

const DRY_RUN = process.argv.includes('--dry-run');
const STORE = process.env.SHOPIFY_STORE;
const TOKEN = process.env.SHOPIFY_ADMIN_TOKEN;

if (!DRY_RUN && (!STORE || !TOKEN)) {
  console.error(
    'Set SHOPIFY_STORE and SHOPIFY_ADMIN_TOKEN, or pass --dry-run to print what would be created.'
  );
  process.exit(1);
}

const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'shopify/definitions.json'), 'utf8'));

async function graphql(query, variables) {
  const response = await fetch(`https://${STORE}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': TOKEN,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }

  const body = await response.json();
  if (body.errors) {
    throw new Error(`GraphQL: ${JSON.stringify(body.errors)}`);
  }
  return body.data;
}

const METAFIELD_MUTATION = `
  mutation CreateMetafieldDefinition($definition: MetafieldDefinitionInput!) {
    metafieldDefinitionCreate(definition: $definition) {
      createdDefinition { id name key namespace }
      userErrors { field message code }
    }
  }
`;

const METAOBJECT_MUTATION = `
  mutation CreateMetaobjectDefinition($definition: MetaobjectDefinitionCreateInput!) {
    metaobjectDefinitionCreate(definition: $definition) {
      metaobjectDefinition { id type name }
      userErrors { field message code }
    }
  }
`;

/** Strip the $comment and usedBy keys we carry for humans. */
function clean(object) {
  if (Array.isArray(object)) return object.map(clean);
  if (object && typeof object === 'object') {
    return Object.fromEntries(
      Object.entries(object)
        .filter(([key]) => key !== '$comment' && key !== 'usedBy' && key !== 'standard')
        .map(([key, value]) => [key, clean(value)])
    );
  }
  return object;
}

const results = { created: [], skipped: [], failed: [] };

async function createMetafields() {
  for (const metafield of spec.metafields) {
    const label = `${metafield.namespace}.${metafield.key}`;

    if (metafield.standard) {
      console.log(
        `  ~ ${label.padEnd(28)} standard definition - enable it from the admin's ` +
          `standard list so review apps map to it`
      );
      results.skipped.push(label);
      continue;
    }

    if (DRY_RUN) {
      console.log(`  + ${label.padEnd(28)} ${metafield.type}`);
      results.created.push(label);
      continue;
    }

    const data = await graphql(METAFIELD_MUTATION, { definition: clean(metafield) });
    const errors = data.metafieldDefinitionCreate.userErrors;

    if (errors.length === 0) {
      console.log(`  + ${label.padEnd(28)} created`);
      results.created.push(label);
    } else if (errors.some((e) => e.code === 'TAKEN')) {
      console.log(`  = ${label.padEnd(28)} already exists`);
      results.skipped.push(label);
    } else {
      console.log(`  ! ${label.padEnd(28)} ${errors.map((e) => e.message).join('; ')}`);
      results.failed.push(label);
    }
  }
}

async function createMetaobjects() {
  for (const metaobject of spec.metaobjects) {
    const label = metaobject.type;

    if (DRY_RUN) {
      console.log(
        `  + ${label.padEnd(28)} ${metaobject.fieldDefinitions.length} fields: ` +
          metaobject.fieldDefinitions.map((f) => f.key).join(', ')
      );
      results.created.push(label);
      continue;
    }

    const data = await graphql(METAOBJECT_MUTATION, { definition: clean(metaobject) });
    const errors = data.metaobjectDefinitionCreate.userErrors;

    if (errors.length === 0) {
      console.log(`  + ${label.padEnd(28)} created`);
      results.created.push(label);
    } else if (errors.some((e) => e.code === 'TAKEN' || /already/i.test(e.message))) {
      console.log(`  = ${label.padEnd(28)} already exists`);
      results.skipped.push(label);
    } else {
      console.log(`  ! ${label.padEnd(28)} ${errors.map((e) => e.message).join('; ')}`);
      results.failed.push(label);
    }
  }
}

console.log(
  DRY_RUN ? 'Dry run - nothing will be created.\n' : `Creating definitions on ${STORE}\n`
);

console.log('Metafields');
await createMetafields();

console.log('\nMetaobjects');
await createMetaobjects();

console.log(
  `\n${results.created.length} created, ${results.skipped.length} skipped, ${results.failed.length} failed`
);

if (results.failed.length > 0) process.exit(1);
