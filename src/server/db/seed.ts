import { seedDemoDatabase } from './demo-seed';

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run demo seed in production (NODE_ENV=production).');
    process.exit(1);
  }

  const confirmed =
    process.argv.includes('--confirm-dev') || process.env.ACEDRA_ALLOW_DEMO_SEED === 'true';

  if (!confirmed) {
    console.error(
      'Development demo seeding requires explicit confirmation.\n' +
        'Run: npm run db:seed -- --confirm-dev\n' +
        '(or set ACEDRA_ALLOW_DEMO_SEED=true in a non-production environment).',
    );
    process.exit(1);
  }

  const force = process.argv.includes('--force');
  const modeArg = process.argv.includes('--single') ? 'single' : 'multi';

  const result = await seedDemoDatabase({ force, mode: modeArg });
  if (result.skipped) {
    console.log(result.reason ?? 'Demo seed skipped.');
    process.exit(0);
  }

  console.log(`Seeded Acedra development demo data (${result.mode} mode) successfully:`);
  for (const inst of result.institutions) {
    console.log(`  - ${inst.name} (slug: ${inst.slug})`);
  }
  console.log('  Development demo accounts (DO NOT USE IN PRODUCTION):');
  console.log('    Northbridge: admin@northbridge.demo / instructor@northbridge.demo / student@northbridge.demo');
  if (result.mode === 'multi') {
    console.log('    Meridian:    admin@meridian.demo');
  }
  console.log('    Password:    AcedraDemo123!');
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
