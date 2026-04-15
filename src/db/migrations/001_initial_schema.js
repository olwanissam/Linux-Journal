exports.up = async function(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');

  await knex.schema.createTable('entries', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.text('title').notNullable();
    table.timestamp('deleted_at').defaultTo(null);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('paragraphs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('entry_id').notNullable().references('id').inTable('entries').onDelete('CASCADE');
    table.text('content').notNullable();
    table.integer('position').notNullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
  });

  await knex.schema.raw('CREATE INDEX IF NOT EXISTS idx_paragraphs_entry_id ON paragraphs(entry_id)');
  await knex.schema.raw('CREATE INDEX IF NOT EXISTS idx_paragraphs_position ON paragraphs(entry_id, position)');

  await knex.schema.createTable('emotions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('entry_id').notNullable().references('id').inTable('entries').onDelete('CASCADE');
    table.text('emotion').notNullable();
    table.decimal('temperature', 3, 2).notNullable();
    table.decimal('confidence', 3, 2).notNullable();
    table.text('evidence');
    table.timestamp('created_at').defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('habits', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('entry_id').notNullable().references('id').inTable('entries').onDelete('CASCADE');
    table.text('habit').notNullable();
    table.enum('frequency', ['daily', 'weekly', 'monthly', 'rarely', 'unknown'], { useNative: true, enumName: 'habit_frequency' });
    table.decimal('confidence', 3, 2).notNullable();
    table.text('evidence');
    table.timestamp('created_at').defaultTo(knex.fn.now());
  });

  await knex.schema.raw('CREATE INDEX IF NOT EXISTS idx_emotions_entry_id ON emotions(entry_id)');
  await knex.schema.raw('CREATE INDEX IF NOT EXISTS idx_habits_entry_id ON habits(entry_id)');
};

exports.down = async function(knex) {
  await knex.schema.dropTableIfExists('habits');
  await knex.schema.dropTableIfExists('emotions');
  await knex.schema.dropTableIfExists('paragraphs');
  await knex.schema.dropTableIfExists('entries');
  await knex.raw('DROP EXTENSION IF EXISTS "uuid-ossp"');
};
