import path from 'node:path'
import { expect, it } from 'vitest'
import { createTestDatabase } from '../__tests__/pglite-pool.js'
import { applyMigrations, loadMigrations } from './migrations.js'
import { verifyReleaseSchema } from './release-schema.js'

it('upgrades a product database in place, preserves an existing account and refuses to replay its external history', async () => {
  const db = await createTestDatabase(false)
  try {
    const migrations = await loadMigrations(path.resolve('supabase/migrations'))
    const appended = migrations.filter(m => m.name >= '016')
    expect(appended.map(m => m.name)).toEqual([
      '016_generation_requests.sql',
      '017_private_backend_permissions.sql',
      '018_outfit_feedback.sql',
      '019_shop_products.sql',
      '020_saved_looks_worn_log.sql',
      '021_garment_attributes.sql',
      '022_starter_closets.sql',
      '023_friend_history_window.sql',
      '024_public_outfit_polls.sql',
      '025_outfit_titles.sql',
      '026_person_image_history.sql',
      '027_free_plan_credits_default.sql',
      '028_style_profiles.sql',
      '029_koc_review.sql',
      '030_koc_inspiration.sql',
      '031_feature_flags.sql',
      '032_koc_post_events.sql',
      '033_hidden_posts.sql',
      '034_garment_names.sql',
      '035_wardrobe_analysis_consent.sql',
      '036_auth_profile_trigger_insert_only.sql',
      '037_onboarding_states.sql',
      '038_db_hardening.sql',
      '039_social_feed_indexes.sql',
      '040_hidden_polls.sql',
      '041_review_indexes.sql',
      '042_recommendation_impressions.sql',
      '043_function_execute_defaults.sql',
      '044_extraction_reservations.sql',
      '045_social_privacy.sql',
      '046_deleted_account_credits.sql',
      '047_drop_social_state.sql',
      '048_direct_bank_transfer.sql',
      '049_shop_product_details.sql',
    ])
    for (const migration of migrations.filter(m => m.name < '016')) await db.pool.query(migration.sql)
    const id = '22442244-2244-4244-8244-224422442244'
    await db.createUser(id, 'upgrade@example.test', 'Existing Fitsy user')
    await expect(verifyReleaseSchema(db.pool)).rejects.toThrow('Missing Fitsy schema')
    await expect(applyMigrations(db.pool, migrations)).rejects.toThrow('Existing Fitsy database')
    for (const migration of appended.filter(m => m.name < '048')) await db.pool.query(migration.sql)
    await db.pool.query("INSERT INTO shop_products(id,owner_id,title,affiliate_url) VALUES ($1,$1,'Áo mẫu','https://s.shopee.vn/old')", [id])
    await db.pool.query("INSERT INTO payment_orders(id,user_id,customer_email,customer_name,plan_id,provider,provider_order_id,amount_vnd) VALUES ($1,$1,'legacy@example.test','Legacy','plus','payos','1234',99000)", [id])
    for (const migration of appended.filter(m => m.name >= '048')) await db.pool.query(migration.sql)
    expect((await db.pool.query('SELECT provider,bank_transfer_details FROM payment_orders WHERE id=$1', [id])).rows[0]).toEqual({ provider: 'payos', bank_transfer_details: null })
    expect((await db.pool.query('SELECT title,shopping_details FROM shop_products WHERE id=$1', [id])).rows[0]).toEqual({ title: 'Áo mẫu', shopping_details: null })
    await verifyReleaseSchema(db.pool)
    expect((await db.pool.query('SELECT display_name FROM public.profiles WHERE id=$1', [id])).rows[0]?.display_name).toBe('Existing Fitsy user')

    const hasLegacySocial = async () => (await db.pool.query("SELECT to_regclass('public.social_state') IS NOT NULL AS kept")).rows[0]?.kept
    expect(await hasLegacySocial()).toBe(false)
    const dropLegacySocial = migrations.find(m => m.name === '047_drop_social_state.sql')!
    await db.pool.query('create table public.social_state (id smallint primary key, data jsonb not null)')
    await db.pool.query(`insert into public.social_state(id, data) values (1, '{"profiles":[{"id":"x"}],"friends":[]}')`)
    await db.pool.query(dropLegacySocial.sql)
    expect(await hasLegacySocial()).toBe(true)
    await db.pool.query("insert into public.social_profiles(user_id, username, invite_code) values ($1, 'upgraded', 'upgrade-code')", [id])
    await db.pool.query(dropLegacySocial.sql)
    expect(await hasLegacySocial()).toBe(false)

    await db.pool.query('grant select on public.generation_requests to authenticated')
    await expect(verifyReleaseSchema(db.pool)).rejects.toThrow('privileges')
  } finally { await db.close() }
})
