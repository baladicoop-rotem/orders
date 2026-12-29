// Seed script: applies schema + inserts categories, products, pickup points, settings.
// Usage: DATABASE_URL=postgres://... node db/seed.mjs
import { neon } from "@neondatabase/serverless";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const sql = neon(process.env.DATABASE_URL);
const __dirname = dirname(fileURLToPath(import.meta.url));

// [name_he, price, max_qty, available]
const DATA = {
  "שמן וזיתים": [
    ["פח 5 ליטר שמן זית (מסיק 2024) בכבישה קרה", 290, 3, true],
    ["ג'ריקן 16 ליטר שמן זית (מסיק 2024) בכבישה קרה", 880, 2, true],
    ["פח 5 ליטר שמן זית (מסיק 2025) בכבישה קרה", 330, 3, true],
    ["ג'ריקן 16 ליטר שמן זית (מסיק 2025) בכבישה קרה", 1000, 2, true],
    ["ק\"ג זיתים ירוקים", 45, 3, true],
    ["ק\"ג זיתים שחורים מיובשים", 55, 3, true],
    ["חצילים כבושים בשמן זית ממולאים באגוזים (300 גרם)", 50, 3, true],
    ["כרובית מוחמצת (250 גרם)", 25, 3, true],
    ["לפת מוחמצת (250 גרם)", 25, 3, true],
    ["מלפפונים חמוצים (400 גרם)", 25, 3, true],
    ["חצילים כבושים חמוצים (300 גרם)", 30, 3, false],
  ],
  "תבשילים ביתיים": [
    ["חצי ק\"ג עלי גפן ממולאים באורז ותבלינים", 50, 3, true],
    ["חצי ק\"ג עלי כרוב ממולאים באורז ותבלינים", 50, 3, true],
    ["חצי ק\"ג קישואים ממולאים באורז ותבלינים", 45, 3, true],
    ["חצי ק\"ג מקלובה", 35, 3, true],
    ["חצי ק\"ג קבסה - אורז עם ירקות ושקדים", 35, 3, true],
    ["חצי ק\"ג מסח'ן צמחוני", 45, 3, true],
    ["פלפל ממולא באורז", 45, 3, true],
    ["חצילים ממולאים בבורגול (1/2 ק\"ג)", 45, 3, true],
    ["תפוחי אדמה ממולאים בירקות (1/2 ק\"ג)", 45, 3, true],
    ["בצל ממולא באורז (1/2 ק\"ג)", 45, 3, true],
    ["גזר ממולא באורז (1/2 ק\"ג)", 45, 3, true],
    ["חצי ק\"ג מג'דרה", 35, 3, true],
    ["תערובת להכנת פלאפל", 30, 3, true],
    ["מרק מלוחייה", 25, 3, true],
    ["מרק עדשים, תפו\"א וגזר", 35, 3, true],
    ["חצי ק\"ג תבשיל שעועית ברוטב", 35, 3, false],
    ["חצי ק\"ג חציל ועגבניות בשום ובצל", 35, 3, false],
    ["חצי ק\"ג תבשיל במיה", 35, 3, false],
    ["חצי ק\"ג תרד מטוגן בבצל", 50, 3, false],
  ],
  "גבינות וסלטים": [
    ["חצי ק\"ג גבינה לבנה חצי קשה (מחלב כבשים)", 30, 3, true],
    ["חצי ק\"ג לבנה (מחלב כבשים)", 50, 3, true],
    ["חצי קילו חומוס (מובל עם קרחונים עד לנקודת החלוקה)", 25, 3, true],
    ["טבולה - 400 גרם", 30, 3, true],
    ["סלט כרוב - 400 גרם", 25, 3, true],
    ["כרובית בטחינה (400 גרם)", 35, 3, false],
    ["ממרח פלפל שאטה - 250 גרם", 15, 3, false],
  ],
  "לחמים ומאפים מלוחים": [
    ["שקית 5 מאפים של בצק במילוי תרד", 30, 3, true],
    ["שקית 4 לאפות עירקיות", 10, 3, true],
    ["שקית 4 לאפות דקות (שרק)", 10, 3, true],
    ["שקית 10 פיתות", 10, 3, true],
  ],
  "מתוקים ביתיים": [
    ["גרנולה עם קווקר, אגוזים, גרעיני חמניה, גרעיני דלעת ושקדים - 400 גרם", 0, 3, false],
    ["חצי ק\"ג מעמול ממולא תמרים (טבעוני)", 45, 3, true],
    ["חצי ק\"ג עוגת סולת עם תבלין חילבה (טבעוני)", 30, 3, true],
    ["חצי ק\"ג עוגת בסבוסה (טבעוני)", 30, 3, true],
    ["חצי ק\"ג עוגיות קוואקר", 35, 3, true],
    ["חצי ק\"ג עוגיות אגוזים, שקדים ושומשום", 50, 3, true],
    ["חצי ק\"ג עוגיות גזר וקוקוס", 40, 3, true],
    ["6 יחידות קטאיף", 40, 3, true],
    ["ריבת ענבים ביתית (500 גרם)", 30, 3, true],
    ["ריבת חבושים ביתית (500 גרם)", 30, 3, true],
    ["דבש אורגני (500 גרם)", 75, 3, true],
    ["250 גרם דיבס (סירופ) ענבים (100% טבעי)", 25, 3, false],
    ["250 גרם דיבס (סירופ) זערור סמיך (100% טבעי)", 35, 3, false],
    ["250 גרם דיבס (סירופ) זערור (100% טבעי)", 35, 3, false],
  ],
  "תבלינים, אגוזים ופירות יבשים": [
    ["250 גרם צימוקים (עם חרצנים)", 15, 3, true],
    ["500 גרם דבלים", 40, 3, true],
    ["עגבניות מיובשות (500 גרם)", 55, 3, true],
    ["זעתר 250 גרם", 25, 3, true],
    ["סומאק 100 גרם", 10, 3, true],
    ["לדר ענבים", 25, 3, true],
    ["חצי קילו שקדים", 40, 3, true],
    ["ק\"ג אגוז מלך לא קלוף", 40, 3, true],
    ["מלוחייה טחונה 250 גרם", 30, 3, false],
    ["שקדים ירוקים 250 גרם", 15, 3, false],
    ["ק\"ג פקאן לא קלוף", 50, 3, false],
    ["חרובים - חצי קילו", 15, 3, false],
  ],
  "ירקות בלדי": [
    ["קילו פקוס", 25, 3, true],
    ["קילו שעועית", 20, 3, true],
    ["תרד 1/2 קילו", 10, 3, true],
    ["קילו תירס", 10, 3, true],
    ["בצל ירוק 5 יחידות", 10, 3, true],
    ["כרובית", 10, 3, true],
    ["קילו פלפל (לא חריף)", 10, 3, true],
    ["קילו עגבניות", 10, 3, true],
    ["קילו מלפפונים", 13, 3, true],
    ["קילו קישואים", 13, 3, true],
    ["צנוניות 4 יחידות", 10, 3, true],
    ["קילו חציל", 10, 3, true],
    ["שום - 4 ראשים", 10, 3, true],
    ["פטרוזיליה - צרור", 5, 3, true],
    ["נענע - צרור", 5, 3, true],
    ["חסה", 7, 3, true],
    ["עלי גפן ועלי כרוב לבית הקפה", 0, 3, false],
    ["דלעת (קילו)", 15, 3, false],
    ["כרוב סגול", 14, 3, false],
    ["כרוב לבן", 18, 3, false],
    ["קולרבי 1 ק\"ג", 10, 3, false],
    ["ברוקולי", 15, 3, false],
    ["מנגולד (צרור)", 8, 3, false],
    ["אפונה טרייה בתרמיל - קילו", 22, 3, false],
    ["צרור בבונג (קמומיל) טרי", 10, 3, false],
    ["קילו פול", 10, 5, false],
  ],
  "פירות": [
    ["קילו אפרסק", 22, 3, true],
    ["קילו שזיפים", 25, 3, true],
    ["לימון 1 ק\"ג", 10, 3, true],
    ["קלמנטינה 1 ק\"ג", 10, 5, false],
    ["אשכוליות 3 יחידות", 10, 3, false],
    ["קילו תאנים", 25, 1, false],
    ["סברס קלוף 4 יחידות", 20, 3, false],
    ["סברס לא קלוף 4 יחידות", 10, 3, false],
    ["קילו ענבים לבנים (עם חרצנים)", 25, 3, false],
    ["קילו ענבים אדומים (עם חרצנים)", 25, 3, false],
    ["משמש 1 ק\"ג", 30, 5, false],
    ["קילו רימונים", 10, 3, false],
    ["פומלית (2 יחידות)", 12, 3, false],
    ["קילו שסק", 20, 3, false],
    ["תפוז 1 ק\"ג", 12, 3, false],
    ["תות עץ - 500 גרם", 15, 3, false],
  ],
  "רקמה ועבודת יד": [
    ["תיק רקום", 150, 5, true],
    ["ארנק רקום", 100, 5, true],
  ],
};

const PICKUP_POINTS = [
  ["שכונת בקעה", "בקעה", "נעמי", "רחוב מנשה 16", "054-4529218"],
  ["שכונת קטמון", "קטמון", "אן", "הגדוד העברי 9 דירה 6", "054-6360511"],
  ["שכונת בית הכרם", "בית הכרם", "קובי", "רחוב ביאליק 14 דירה 2", "052-3124215"],
];

async function main() {
  // Apply schema
  const schema = readFileSync(join(__dirname, "schema.sql"), "utf8");
  for (const stmt of schema.split(";").map((s) => s.trim()).filter(Boolean)) {
    await sql.query(stmt);
  }
  console.log("schema applied");

  const existing = await sql`SELECT COUNT(*)::int AS n FROM products`;
  if (existing[0].n > 0) {
    console.log(`products table already has ${existing[0].n} rows — skipping seed`);
    return;
  }

  const regularRound = await sql`
    INSERT INTO round_types (slug, name_he, ordering_open, closed_message, intro_text)
    VALUES ('regular', 'הזמנה רגילה', TRUE,
      'ההזמנות סגורות כרגע. המערכת תיפתח שוב לקראת סבב החלוקה הבא — עקבו אחר ההודעות בקבוצת הווטסאפ.',
      'שלום וברוכ/ה הבא/ה לטופס ההזמנה מהתוצרת של ולאג''ה. איסוף ההזמנות הוא ביום חמישי בערב — יש להזמין עד יום שלישי בלילה. התשלום במזומן בעת איסוף ההזמנה ועובר במלואו למשפחות בכפר.')
    ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug
    RETURNING id`;
  const regularRoundId = regularRound[0].id;
  await sql`
    INSERT INTO round_types (slug, name_he, allow_home_delivery)
    VALUES ('tel_aviv', 'סבב תל אביב', FALSE)
    ON CONFLICT (slug) DO NOTHING`;
  console.log("round types inserted");

  let catOrder = 0;
  for (const [catName, products] of Object.entries(DATA)) {
    const cat = await sql`INSERT INTO categories (name_he, sort_order) VALUES (${catName}, ${catOrder++}) RETURNING id`;
    const catId = cat[0].id;
    let prodOrder = 0;
    for (const [name, price, maxQty, available] of products) {
      await sql`INSERT INTO products (name_he, price, category_id, max_qty, is_available, sort_order)
                VALUES (${name}, ${price}, ${catId}, ${maxQty}, ${available}, ${prodOrder++})`;
    }
    console.log(`category "${catName}": ${products.length} products`);
  }

  for (const [name, neighborhood, contact, address, phone] of PICKUP_POINTS) {
    await sql`INSERT INTO pickup_points (name, neighborhood, contact_name, address, phone, pickup_hours, instructions, round_type_id)
              VALUES (${name}, ${neighborhood}, ${contact}, ${address}, ${phone}, 'החל מהשעה 19:00', '', ${regularRoundId})`;
  }
  console.log("pickup points inserted");

  const defaults = {
    pickup_start_time: "19:00",
    delivery_time_range: "18:00-20:00",
    admin_email: "",
    packaging_deduction_amount: "1",
  };
  for (const [k, v] of Object.entries(defaults)) {
    await sql`INSERT INTO settings (key, value) VALUES (${k}, ${v}) ON CONFLICT (key) DO NOTHING`;
  }
  console.log("settings inserted");
  console.log("done ✔");
}

main().catch((e) => { console.error(e); process.exit(1); });
