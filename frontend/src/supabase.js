// ──────────────────────────────────────────────
// MOCK Supabase client — Supabase is currently disabled.
// All calls return empty/success results so the app works offline.
// To re-enable Supabase, restore the original supabase.js:
//
//   import { createClient } from '@supabase/supabase-js'
//   const SUPABASE_URL = "https://your-project.supabase.co"
//   const SUPABASE_ANON_KEY = "your-anon-key"
//   const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
//   export { supabase }
// ──────────────────────────────────────────────

function createNoopQueryBuilder() {
  const result = { data: [], error: null, count: 0 };

  const builder = {
    select: (...args) => builder,
    insert: (...args) => builder,
    update: (...args) => builder,
    delete: (...args) => builder,
    upsert: (...args) => builder,
    eq: (...args) => builder,
    neq: (...args) => builder,
    gt: (...args) => builder,
    gte: (...args) => builder,
    lt: (...args) => builder,
    lte: (...args) => builder,
    like: (...args) => builder,
    ilike: (...args) => builder,
    in: (...args) => builder,
    is: (...args) => builder,
    or: (...args) => builder,
    and: (...args) => builder,
    not: (...args) => builder,
    order: (...args) => builder,
    limit: (...args) => builder,
    single: (...args) => builder,
    maybeSingle: (...args) => builder,
    range: (...args) => builder,
    filter: (...args) => builder,
    match: (...args) => builder,
    textSearch: (...args) => builder,
    csv: (...args) => builder,
    // Make it awaitable — this is the key part
    then: (resolve, reject) => {
      return Promise.resolve(result).then(resolve, reject);
    },
  };

  return builder;
}

const supabase = {
  from: (table) => createNoopQueryBuilder(),
  rpc: (fn, params) => Promise.resolve({ data: null, error: null }),
  auth: {
    getSession: () => Promise.resolve({ data: { session: null }, error: null }),
    getUser: () => Promise.resolve({ data: { user: null }, error: null }),
    onAuthStateChange: (callback) => ({
      data: {
        subscription: { unsubscribe: () => {} },
      },
    }),
    signInWithPassword: () => Promise.resolve({ data: {}, error: null }),
    signUp: () => Promise.resolve({ data: {}, error: null }),
    signOut: () => Promise.resolve({ error: null }),
  },
  storage: {
    from: (bucket) => ({
      upload: () => Promise.resolve({ data: null, error: null }),
      getPublicUrl: () => ({ data: { publicUrl: '' } }),
      download: () => Promise.resolve({ data: null, error: null }),
      remove: () => Promise.resolve({ data: null, error: null }),
    }),
  },
};

export { supabase };
