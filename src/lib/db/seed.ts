// Run: npx tsx src/lib/db/seed.ts  (requires DATABASE_URL)
import { getDb, projects, users } from "./index";
import type { SchemaGraph } from "@/types/schema";

const sample: SchemaGraph = {
  tables: [
    {
      id: "tbl_users",
      name: "users",
      position: { x: 100, y: 100 },
      columns: [
        { id: "col_1", name: "id", type: "uuid", isPrimary: true, isNullable: false, isUnique: true },
        { id: "col_2", name: "email", type: "varchar(255)", isPrimary: false, isNullable: false, isUnique: true },
      ],
    },
    {
      id: "tbl_orders",
      name: "orders",
      position: { x: 450, y: 100 },
      columns: [
        { id: "col_3", name: "id", type: "uuid", isPrimary: true, isNullable: false, isUnique: true },
        { id: "col_user_id", name: "user_id", type: "uuid", isPrimary: false, isNullable: false, isUnique: false },
      ],
    },
  ],
  relations: [
    {
      id: "rel_1",
      sourceTableId: "tbl_orders",
      sourceColumnId: "col_user_id",
      targetTableId: "tbl_users",
      targetColumnId: "col_1",
      cardinality: "1:N",
    },
  ],
} as SchemaGraph;

async function main() {
  const db = getDb();
  const [user] = await db
    .insert(users)
    .values({ email: "demo@relatia.ai", name: "Demo User" })
    .onConflictDoUpdate({ target: users.email, set: { name: "Demo User" } })
    .returning();
  await db
    .insert(projects)
    .values({ userId: user.id, title: "Demo E-commerce", slug: "demo-ecommerce", isPublic: true, schemaJson: sample })
    .onConflictDoNothing({ target: projects.slug });
  console.log("Seed complete");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
