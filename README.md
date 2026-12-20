# Kikosi Kazi UVCCM CIVE

Kila mhusika anaandika watu aliowaleta kwenye tukio au kikao na kuona watu wake tu. Admin anaona wote.

## Kuweka kwenye Vercel

1. **GitHub**: weka mafaili haya yote kwenye repo (badilisha ya zamani; futa `index.html`, `config.js`, `logo.png`, `supabase.sql` na `supabase_update.sql` zilizokuwa nje ya folda). Repo ni vizuri iwe *private*.
2. **Vercel**: Add New > Project > chagua repo. Kama project ipo tayari, tumia hiyo hiyo. Framework Preset: **Other**.
3. **Database**: ndani ya project, fungua **Storage** > Create Database > **Neon (Postgres)** > iunganishe na project. `DATABASE_URL` inawekwa yenyewe.
4. **Namba ya siri ya admin**: Settings > Environment Variables > ongeza `ADMIN_PASSWORD` (angalau herufi 10, isiyokisika kirahisi).
5. **Deployments** > Redeploy.

Jedwali za database na majina 11 ya wahusika vinaundwa vyenyewe tovuti inapofunguliwa mara ya kwanza. Huendeshi SQL yoyote.

## Kuanza kutumia

1. Ingia kwa `ADMIN_PASSWORD`.
2. **Matukio** > Weka tukio jipya.
3. **Wahusika** > Tengeneza namba ya siri > Tuma WhatsApp. Kila mmoja atumiwe yake mwenyewe.

## Data ya mfumo wa zamani (Supabase)

1. Supabase > Table Editor > `entries` > Export to CSV.
2. Kwenye mfumo mpya: Matukio > Leta data ya mfumo wa zamani.
3. Supabase > SQL Editor > endesha `db/supabase_funga.sql`, ili data ya zamani isibaki wazi kwa umma.

## Ruhusa

Ukaguzi wote unafanyika kwenye server (`lib/actions.js`), si kwenye browser. Namba za siri huhifadhiwa kama hash. Kubadilisha `ADMIN_PASSWORD` (na Redeploy) humtoa kila aliyeingia kama admin.

## Kuendesha kwenye kompyuta yako

Nakili `.env.example` kuwa `.env`, jaza thamani, kisha `npm install` na `npm run dev`. Majaribio: `DATABASE_URL=<database tupu> npm test`.
