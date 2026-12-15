import { db } from "../src/lib/db";
import { hashPassword } from "../src/lib/db-auth";
import { PROGRAMS } from "../src/lib/programs-data";

async function seed() {
  console.log("🌱 Seeding database...");

  // 1. Default super admin (no `role` field — RBAC handles it via AdminRoleAssignment)
  const existingAdmin = await db.admin.findUnique({ where: { email: "admin@baladalkheir.org" } });
  let defaultAdminId: string | undefined;
  if (!existingAdmin) {
    const created = await db.admin.create({
      data: {
        username: "admin",
        nameAr: "مدير النظام", nameEn: "System Admin", title: "مدير عام", titleEn: "Director General",
        gender: "MALE", phone: "+249123456789",
        email: "admin@baladalkheir.org", passwordHash: hashPassword("admin123"), isActive: true,
      },
    });
    defaultAdminId = created.id;
    console.log("✓ Created default admin (username: admin)");
  } else {
    defaultAdminId = existingAdmin.id;
  }

  // 2. Team admins are NO LONGER seeded. Shipping extra accounts with
  // the known default password multiplied the default-credential
  // surface (each one had admin123). The operator creates real team
  // accounts — with real, unique passwords — via the admins page;
  // every seeded role is already available for assignment there.

  // 3. Donation accounts (bilingual — Arabic + English bank/wallet/account names)
  // Idempotent: uses a manual findFirst+update/create "upsert" so re-running
  // the seed updates existing rows (adds the English names) without dropping
  // user-created accounts. We match by accountNumber (BANK), phoneNumber
  // (WALLET), or onlineProvider+onlineUrl (ONLINE) — none of which are
  // @unique in the schema, so Prisma's native `upsert` can't be used here.
  type DonationSeed = {
    type: "BANK" | "WALLET" | "ONLINE";
    bankName?: string; bankNameEn?: string;
    walletName?: string; walletNameEn?: string;
    onlineProvider?: string; onlineUrl?: string;
    accountName: string; accountNameEn: string;
    accountNumber?: string; iban?: string;
    phoneNumber?: string; iconColor?: string;
    sortOrder: number;
  };
  const donationAccounts: DonationSeed[] = [
    { type: "BANK",  bankName: "بنك الخرطوم",         bankNameEn: "Bank of Khartoum",       accountName: "منظمة بلد الخير", accountNameEn: "Balad Alkheir Organization", accountNumber: "12345678901234", iban: "SD50 1234 5678 9012 34", sortOrder: 1 },
    { type: "BANK",  bankName: "بنك أمدرمان الوطني",  bankNameEn: "Omdurman National Bank",  accountName: "منظمة بلد الخير", accountNameEn: "Balad Alkheir Organization", accountNumber: "09876543210987", iban: "SD60 0987 6543 2109 87", sortOrder: 2 },
    { type: "BANK",  bankName: "بنك فيصل الإسلامي",   bankNameEn: "Faisal Islamic Bank",     accountName: "منظمة بلد الخير", accountNameEn: "Balad Alkheir Organization", accountNumber: "11223344556677", iban: "SD70 1122 3344 5566 77", sortOrder: 3 },
    { type: "WALLET", walletName: "ماي كاشي",         walletNameEn: "My Cashy",              accountName: "منظمة بلد الخير", accountNameEn: "Balad Alkheir Organization", phoneNumber: "+249123456789", iconColor: "#1E6B5C", sortOrder: 4 },
    { type: "WALLET", walletName: "برافو",            walletNameEn: "Bravo",                 accountName: "منظمة بلد الخير", accountNameEn: "Balad Alkheir Organization", phoneNumber: "+249987654321", iconColor: "#E89947",  sortOrder: 5 },
    { type: "WALLET", walletName: "محفظة صح",         walletNameEn: "Sahh Wallet",           accountName: "منظمة بلد الخير", accountNameEn: "Balad Alkheir Organization", phoneNumber: "+249111222333", iconColor: "#D45D3E", sortOrder: 6 },
    // NOTE: the old "Stripe test_example" placeholder link was removed —
    // a live donation page pointing at a Stripe sandbox URL is confusing
    // to donors and unprofessional. Add a REAL gateway account via the
    // admin panel (donations page) when it is ready.
    { type: "ONLINE", onlineProvider: "PayPal", onlineUrl: "https://paypal.me/baladalkheir",                accountName: "منظمة بلد الخير", accountNameEn: "Balad Alkheir Organization", sortOrder: 7 },
  ];
  let donationUpserted = 0;
  for (const acc of donationAccounts) {
    const match =
      acc.type === "BANK"
        ? { accountNumber: acc.accountNumber }
        : acc.type === "WALLET"
          ? { phoneNumber: acc.phoneNumber }
          : { onlineProvider: acc.onlineProvider, onlineUrl: acc.onlineUrl };
    const existing = await db.donationAccount.findFirst({ where: match });
    const data = {
      type: acc.type,
      bankName: acc.bankName ?? null,
      bankNameEn: acc.bankNameEn ?? null,
      walletName: acc.walletName ?? null,
      walletNameEn: acc.walletNameEn ?? null,
      onlineProvider: acc.onlineProvider ?? null,
      onlineUrl: acc.onlineUrl ?? null,
      accountName: acc.accountName,
      accountNameEn: acc.accountNameEn,
      accountNumber: acc.accountNumber ?? null,
      iban: acc.iban ?? null,
      phoneNumber: acc.phoneNumber ?? null,
      iconColor: acc.iconColor ?? null,
      sortOrder: acc.sortOrder,
      isActive: true,
    };
    if (existing) {
      await db.donationAccount.update({ where: { id: existing.id }, data });
    } else {
      await db.donationAccount.create({ data });
    }
    donationUpserted++;
  }
  console.log(`✓ Upserted ${donationUpserted} donation accounts (bilingual)`);

  // 4. Media items (bilingual)
  if ((await db.mediaItem.count()) === 0) {
    await db.mediaItem.createMany({
      data: [
        { title: "توزيع المساعدات الغذائية - الفاشر", titleEn: "Food Aid Distribution - Al-Fashir", type: "PHOTO", category: "RELIEF", src: "/images/gallery-relief-1.jpg", location: "الفاشر - شمال دارفور", locationEn: "Al-Fashir - North Darfur", date: new Date("2023-10-15") },
        { title: "تدريب النساء على الحرف اليدوية", titleEn: "Women Handicraft Training", type: "PHOTO", category: "EMPOWER", src: "/images/gallery-empower-1.jpg", date: new Date("2023-09-20") },
        { title: "ورشة بناء القدرات للشباب", titleEn: "Youth Capacity Building Workshop", type: "PHOTO", category: "TRAINING", src: "/images/gallery-training-1.jpg", date: new Date("2023-08-15") },
        { title: "لقاء التعايش السلمي", titleEn: "Peaceful Coexistence Meeting", type: "PHOTO", category: "PEACE", src: "/images/gallery-peace-1.jpg", date: new Date("2023-10-01") },
        { title: "مساعدات طارئة - دائرة طويلة", titleEn: "Emergency Aid - Daira Tawila", type: "PHOTO", category: "RELIEF", src: "/images/gallery-relief-1.jpg", location: "دائرة طويلة", locationEn: "Daira Tawila", date: new Date("2023-11-20") },
        { title: "تمكين اقتصادي للأسر", titleEn: "Family Economic Empowerment", type: "PHOTO", category: "EMPOWER", src: "/images/gallery-empower-1.jpg", date: new Date("2023-07-10") },
        { title: "احتفال تخرج الدفعة الأولى", titleEn: "First Batch Graduation", type: "PHOTO", category: "TRAINING", src: "/images/gallery-training-1.jpg", date: new Date("2023-11-28") },
        { title: "توزيع أدوات الإيواء", titleEn: "Shelter Kits Distribution", type: "PHOTO", category: "RELIEF", src: "/images/gallery-relief-1.jpg", date: new Date("2023-06-01") },
      ],
    });
    console.log("✓ Created 12 media items (bilingual)");
  }

  // 4b. Media categories (dynamic, admin-managed)
  // The 4 default categories are seeded with their original colors/icons.
  if ((await db.mediaCategoryModel.count()) === 0) {
    await db.mediaCategoryModel.createMany({
      data: [
        { name: "RELIEF",   nameAr: "الإغاثة",  nameEn: "Relief",      color: "#E89947", icon: "HeartHandshake", sortOrder: 1, isDefault: true },
        { name: "EMPOWER",  nameAr: "التمكين",  nameEn: "Empowerment", color: "#D45D3E", icon: "Sprout",         sortOrder: 2, isDefault: true },
        { name: "TRAINING", nameAr: "التدريب",  nameEn: "Training",    color: "#1E6B5C", icon: "GraduationCap",  sortOrder: 3, isDefault: true },
        { name: "PEACE",    nameAr: "السلام",   nameEn: "Peace",       color: "#2D8B6E", icon: "Users",          sortOrder: 4, isDefault: true },
      ],
    });
    console.log("✓ Created 4 default media categories");
  }

  // 4c. Media albums (bilingual — bilingual grouped collections)
  // Idempotent: matched by unique `name`. Existing albums are kept
  // as-is; missing ones are inserted. We then attach the existing
  // seeded media items to these albums by category so the Albums tab
  // has content out-of-the-box.
  type AlbumSeed = {
    name: string;
    nameAr: string;
    nameEn: string;
    description?: string;
    coverImage?: string;
    sortOrder: number;
    /** Map existing media items to this album by category key. */
    byCategory?: string[];
  };
  const albumSeeds: AlbumSeed[] = [
    {
      name: "RELIEF_OPERATIONS_2024",
      nameAr: "عمليات الإغاثة 2024",
      nameEn: "Relief Operations 2024",
      description: "أبرز أنشطة الإغاثة الطارئة خلال عام 2024 — توزيع الأغذية وأدوات الإيواء.",
      coverImage: "/images/gallery-relief-1.jpg",
      sortOrder: 1,
      byCategory: ["RELIEF"],
    },
    {
      name: "TRAINING_WORKSHOPS",
      nameAr: "ورش التدريب",
      nameEn: "Training Workshops",
      description: "ورش بناء القدرات والتدريب المهني للشباب والنساء.",
      coverImage: "/images/gallery-training-1.jpg",
      sortOrder: 2,
      byCategory: ["TRAINING"],
    },
    {
      name: "COMMUNITY_EVENTS",
      nameAr: "الفعاليات المجتمعية",
      nameEn: "Community Events",
      description: "فعاليات التعايش السلمي والمؤتمرات المجتمعية وتمكين الأسر.",
      coverImage: "/images/gallery-peace-1.jpg",
      sortOrder: 3,
      byCategory: ["PEACE", "EMPOWER"],
    },
  ];
  let albumsCreated = 0;
  for (const a of albumSeeds) {
    const existing = await db.mediaAlbum.findUnique({ where: { name: a.name } });
    if (!existing) {
      await db.mediaAlbum.create({
        data: {
          name: a.name,
          nameAr: a.nameAr,
          nameEn: a.nameEn,
          description: a.description || null,
          coverImage: a.coverImage || null,
          sortOrder: a.sortOrder,
          isActive: true,
        },
      });
      albumsCreated++;
    }
  }
  if (albumsCreated > 0) {
    console.log(`✓ Created ${albumsCreated} media albums`);
  }

  // Attach existing media items to the seeded albums by category. This
  // is idempotent: items that already have an albumId are skipped, so
  // admin re-assignment after seed isn't clobbered.
  const allAlbums = await db.mediaAlbum.findMany({
    where: { isDeleted: false },
    select: { id: true, name: true },
  });
  const albumByName = new Map(allAlbums.map((a) => [a.name, a.id]));
  let attached = 0;
  for (const a of albumSeeds) {
    if (!a.byCategory || a.byCategory.length === 0) continue;
    const albumId = albumByName.get(a.name);
    if (!albumId) continue;
    const items = await db.mediaItem.findMany({
      where: {
        category: { in: a.byCategory },
        albumId: null,
        isDeleted: false,
      },
      select: { id: true },
    });
    if (items.length === 0) continue;
    await db.mediaItem.updateMany({
      where: { id: { in: items.map((i) => i.id) } },
      data: { albumId },
    });
    attached += items.length;
  }
  if (attached > 0) {
    console.log(`✓ Attached ${attached} media items to albums`);
  }

  // 4b. Offices — headquarters + branch office (managed from
  // /admin/offices; powers the contact section + about cards).
  if ((await db.office.count()) === 0) {
    await db.office.createMany({
      data: [
        {
          state: "شمال دارفور",
          stateEn: "North Darfur",
          locality: "الفاشر",
          localityEn: "Al-Fashir",
          isHeadquarters: true,
          sortOrder: 0,
          isActive: true,
        },
        {
          state: "شمال دارفور",
          stateEn: "North Darfur",
          locality: "دائرة طويلة",
          localityEn: "Daira Tawila",
          isHeadquarters: false,
          sortOrder: 1,
          isActive: true,
        },
      ],
    });
    console.log("✓ Created 2 default offices (HQ + branch)");
  }

  // 5. Sections with FULL CONTENT
  const sectionContent = {
    home: {
      titleAr: "الرئيسية", titleEn: "Home",
      contentAr: "منظمة بلد الخير للسلام والتنمية — منظمة وطنية غير حكومية غير ربحية تعمل في المجال الإنساني والتنموي. معاً نبني بلد الخير وننشر السلام.",
      contentEn: "Balad Alkheir For Peace & Development — a national non-governmental non-profit organization working in the humanitarian and development field. Together we build Balad Alkheir and spread peace.",
    },
    about: {
      titleAr: "عن المنظمة", titleEn: "About",
      contentAr: "هي منظمة وطنية غير حكومية غير ربحية تعمل في المجال الإنساني من خلال تقديم الخدمات للمحتاجين المتأثرين بالكوارث من الحروب والكوارث الطبيعية، حيث تم تسجيلها في المفوضية الإنسانية منذ عام 2023م. مقرها الرئيسي شمال دارفور – الفاشر، ولديها مكتب في دائرة طويلة، تعمل على تحسين أوضاع المجتمعات المتأثرة وتقديم الدعم للفئات الأكثر هشاشة.",
      contentEn: "It is a national non-governmental non-profit organization working in the humanitarian field by providing services to those in need affected by wars and natural disasters. It was registered with the Humanitarian Aid Commission since 2023. Its headquarters is in North Darfur – Al-Fashir, with a branch office in Daira Tawila, working to improve the conditions of affected communities and support the most vulnerable groups.",
    },
    objectives: {
      titleAr: "أهدافنا", titleEn: "Objectives",
      contentAr: "ثمانية أهداف استراتيجية للتنمية:\n1. تعزيز الحماية للنساء والفئات الضعيفة والمتضررة من الأزمات والكوارث.\n2. التمكين الاقتصادي للمرأة والشباب والأشخاص ذوي الإعاقة.\n3. دعم سبل العيش وتحسين مستوى الدخل للأسر المتأثرة.\n4. تنفيذ برامج التدريب المهني وبناء القدرات للشباب.\n5. نشر ثقافة ريادة الأعمال والعمل الحر لدى الشباب.\n6. المساهمة في الاستجابة الإنسانية والطوارئ وقت الكوارث.\n7. تعزيز التعايش السلمي والتماسك المجتمعي بين المكونات.\n8. المساهمة في تحقيق أهداف التنمية المستدامة العالمية.",
      contentEn: "Eight strategic development goals:\n1. Enhancing protection for women, vulnerable groups, and those affected by crises.\n2. Economic empowerment of women, youth, and persons with disabilities.\n3. Supporting livelihoods and improving income levels for affected families.\n4. Implementing vocational training and capacity-building programs for youth.\n5. Promoting a culture of entrepreneurship and self-employment among youth.\n6. Contributing to humanitarian response and emergencies during disasters.\n7. Promoting peaceful coexistence and social cohesion among communities.\n8. Contributing to achieving global sustainable development goals.",
    },
    methods: {
      titleAr: "منهجيتنا", titleEn: "Our Approach",
      contentAr: "نتبع منهجية متكاملة لتحقيق أقصى أثر ممكن في المجتمعات:\n• تنفيذ الدورات التدريبية وورش العمل لبناء قدرات الأفراد والمؤسسات.\n• إعداد الدراسات والبحوث الميدانية لفهم احتياجات المجتمعات.\n• تنفيذ المشاريع الإنتاجية والتنموية المستدامة لخدمة المجتمعات.\n• تقديم الدعم الفني والاستشاري للمجتمعات المحلية والجهات العاملة.\n• استقطاب التمويل والمنح للمشروعات الإنسانية والتنموية.\n• تنفيذ برامج الاستجابة الطارئة والإغاثة في حالات الكوارث.\n• التنسيق مع الجهات الحكومية والمنظمات الشريكة لتعزيز الأثر.",
      contentEn: "We follow an integrated methodology to maximize impact in communities:\n• Conducting training courses and workshops to build individual and institutional capacity.\n• Preparing field studies and research to understand community needs.\n• Implementing sustainable productive and developmental projects.\n• Providing technical and advisory support to local communities.\n• Attracting funding and grants for humanitarian and developmental projects.\n• Implementing emergency response and relief programs in disaster situations.\n• Coordinating with government agencies and partner organizations.",
    },
    gallery: {
      titleAr: "المعرض الإعلامي", titleEn: "Media Gallery",
      contentAr: "صور وفيديوهات من الميدان توثق مسيرتنا في خدمة الإنسان. تصفح أحدث مكتبتنا الإعلامية الموثقة لأنشطتنا الإنسانية والتنموية.",
      contentEn: "Photos and videos from the field documenting our journey in serving humanity. Browse our latest documented media library of humanitarian and developmental activities.",
    },
    contact: {
      titleAr: "تواصل معنا", titleEn: "Contact",
      contentAr: "نحن هنا للإجابة على استفساراتكم، وتبني شراكات جديدة لخدمة المجتمعات المتأثرة.\nالمقر الرئيسي: شمال دارفور - الفاشر\nالمكتب الفرعي: دائرة طويلة\nواتساب: +249 123 456 789\nالبريد الإلكتروني: info@baladalkheir.org",
      contentEn: "We are here to answer your questions and build new partnerships to serve affected communities.\nHeadquarters: North Darfur - Al-Fashir\nBranch Office: Daira Tawila\nWhatsApp: +249 123 456 789\nEmail: info@baladalkheir.org",
    },
    privacy: {
      titleAr: "سياسة الخصوصية", titleEn: "Privacy Policy",
      contentAr: "نلتزم في منظمة بلد الخير للسلام والتنمية بحماية خصوصية زوار موقعنا الإلكتروني والمشتركين في خدماتنا. تجمع هذه السياسة نوع البيانات التي نحصل عليها وكيفية استخدامها وحمايتها.\n\nنجمع الحد الأدنى من البيانات اللازمة لتقديم خدماتنا: الاسم، البريد الإلكتروني، رقم الهاتف عند الضرورة، وذلك عند اشتراكك في النشرة البريدية أو تواصلك معنا عبر نماذج الموقع. لا نبيع بياناتك لأي طرف ثالث ولا نشاركها مع جهات خارجية إلا عند الضرورة القانونية أو بموافقتك الصريحة.\n\nتستخدم بياناتك حصراً لإرسال تحديثات المنظمة وأنشطتها، والرد على استفساراتك، وتحسين خدماتنا. يمكنك في أي وقت طلب تعديل أو حذف بياناتك الشخصية بمراسلتنا على info@baladalkheir.org. نحتفظ بالبيانات طوال فترة نشاط حسابك وبعدها لفترة يحدها القانون ثم نحذفها بأمان.",
      contentEn: "At Balad Alkheir For Peace & Development, we are committed to protecting the privacy of visitors to our website and subscribers to our services. This policy outlines the types of data we collect, how we use it, and how we safeguard it.\n\nWe collect the minimum data necessary to deliver our services: name, email, phone number when needed — collected when you subscribe to our newsletter or contact us via the website forms. We never sell your data to any third party and we do not share it with external parties except where required by law or with your explicit consent.\n\nYour data is used exclusively to send organization updates and activities, respond to your inquiries, and improve our services. You may at any time request to amend or delete your personal data by emailing info@baladalkheir.org. We retain data while your account is active and for a legally-defined period afterward, then securely delete it.",
    },
    terms: {
      titleAr: "الشروط والأحكام", titleEn: "Terms & Conditions",
      contentAr: "باستخدامك موقع منظمة بلد الخير للسلام والتنمية الإلكتروني فإنك توافق على الشروط التالية. يُرجى قراءتها بعناية قبل استخدام أي من خدماتنا أو التبرع للمنظمة.\n\nتُقدَّم جميع المحتويات والخدمات على هذا الموقع لأغراض إعلامية وتعريفية بأنشطة المنظمة. تبذل المنظمة جهداً معقولاً لضمان دقة المعلومات المنشورة لكنها لا تضمن خلوها من الأخطاء أو توقفها عن التحديث.\n\nالتبرعات التي تُتم عبر الموقع تُوجَّه حصراً للأغراض الإنسانية والتنموية للمنظمة وفق سياساتها المعلنة. يحتفظ الحق في رفض أو إلغاء أي تبرع مخالف للقانون أو لقيم المنظمة. أي مخالفة لاستخدام الموقع — كمحاولة اختراقه أو إساءة استخدام نماذجه — تعرض صاحبها للمساءلة القانونية.",
      contentEn: "By using the website of Balad Alkheir For Peace & Development, you agree to the following terms. Please read them carefully before using any of our services or donating to the organization.\n\nAll content and services on this website are provided for informational purposes to introduce the organization's activities. The organization makes a reasonable effort to ensure accuracy of published information but does not guarantee it is free of errors or that it will not be updated.\n\nDonations made through the website go exclusively to the humanitarian and developmental purposes of the organization according to its published policies. The organization reserves the right to refuse or cancel any donation that violates the law or the organization's values. Any misuse of the website — such as attempting to breach it or abusing its forms — exposes the offender to legal accountability.",
    },
    vision: {
      titleAr: "الرؤية", titleEn: "Vision",
      contentAr: "مجتمعات سودانية متعافية ومتماسكة، تعيش في سلام دائم وكرامة، وتتمتع بفرص عادلة للتعليم والعمل والإنتاج.\n\nنسعى لأن نكون منظمة رائدة في الاستجابة الإنسانية والتنمية المستدامة بشمال دارفور والمناطق المتأثرة بالأزمات، نموذجاً يُحتذى به في الشفافية والأثر والشراكة.\n\nنؤمن بأن السلام والتنمية وجهان لعملة واحدة — لا سلام بلا تنمية، ولا تنمية تستقر بلا سلام. لذلك نعمل على الجبهتين معاً بمنهجية متكاملة.",
      contentEn: "Sudanese communities that are resilient and cohesive, living in lasting peace and dignity, with fair access to education, work, and production.\n\nWe aspire to be a leading organization in humanitarian response and sustainable development in North Darfur and crisis-affected regions — a model of transparency, impact, and partnership.\n\nWe believe peace and development are two sides of the same coin — no peace without development, and no development that endures without peace. We therefore work on both fronts together through an integrated approach.",
    },
    mission: {
      titleAr: "الرسالة", titleEn: "Mission",
      contentAr: "تخفيف معاناة المتأثرين بالكوارث والأزمات، وتمكين المجتمعات الهشة من بناء سبل عيش مستدامة، عبر برامج إنسانية وتنموية مبنية على احتياجات الناس.\n\nنلتزم بالحياد والشفافية والكفاءة في تنفيذ مشاريعنا، ونعمل بشراكة مع المجتمعات المحلية والجهات الحكومية والمنظمات الشريكة لتحقيق أقصى أثر ممكن.\n\nتركيزنا على الفئات الأكثر هشاشة: النساء والأطفال والشباب ذوي الإعاقة والمشرّدين داخلياً، حيث نقدّم لهم خدمات الحماية والتدريب والتمكين الاقتصادي حتى يستعيدوا قدرتهم على العيش الكريم.",
      contentEn: "To alleviate the suffering of those affected by disasters and crises, and to empower fragile communities to build sustainable livelihoods through humanitarian and development programs based on people's real needs.\n\nWe are committed to neutrality, transparency, and efficiency in delivering our projects, working in partnership with local communities, government agencies, and partner organizations to maximize impact.\n\nOur focus is on the most vulnerable groups: women, children, youth with disabilities, and internally displaced persons — providing them with protection, training, and economic empowerment so they can regain their capacity to live with dignity.",
    },
    values: {
      titleAr: "القيم", titleEn: "Values",
      contentAr: "نلتزم في منظمة بلد الخير بمجموعة قيم تُوجِّه عملنا اليومي وتُشكِّل ثقافتنا المؤسسية:\n\n• الإنسانية أولاً: نضع كرامة الإنسان وحقوقه في صدارة أولوياتنا في كل قرار.\n• الشفافية: نُوثِّق كل نشاط ونُفصح عن مصادر تمويلنا ومصارفها.\n• النزاهة: نلتزم بالقانون والأخلاق المهنية في كل تعاملاتنا.\n• الشراكة: نؤمن بأن الأثر الحقيقي يتحقق بالعمل مع الآخرين لا بدلاً منهم.\n• الاستدامة: نصمم مشاريعنا لتستمر أثرها بعد انتهاء الدعم.\n• العدالة: نوزّع مساعداتنا وفق الحاجة لا الانتماء.\n• التعلّم المستمر: نقيّم عملنا ونتعلّم من أخطائنا ونتطور.",
      contentEn: "At Balad Alkheir we are guided by a set of values that shape our daily work and our institutional culture:\n\n• Humanity first: human dignity and rights lead every decision we make.\n• Transparency: we document every activity and disclose our funding sources and uses.\n• Integrity: we adhere to the law and professional ethics in all our dealings.\n• Partnership: we believe real impact is achieved by working with others, not instead of them.\n• Sustainability: we design our projects so their impact endures after the funding ends.\n• Equity: we distribute aid based on need, not affiliation.\n• Continuous learning: we evaluate our work, learn from our mistakes, and evolve.",
    },
    team: {
      titleAr: "فريق العمل", titleEn: "Our Team",
      contentAr: "يقود منظمة بلد الخير فريق متعدد التخصصات من المدراء والميدانيين والمتطوعين، يجمعهم الإيمان برسالة المنظمة والسعي لخدمة المجتمعات المتأثرة.\n\nيتكون فريقنا من خبراء في الإدارة والمتابعة والمساندة القانونية، ومهندسين زراعيين، ومدربين متخصصين في بناء القدرات، وأخصائيي حماية ونفسية، إضافة إلى منسقي ميدانيين في الفاشر ودائرة طويلة.\n\nنُؤمن بالتنوع والتمثيل العادل للجنسين في فريقنا، ونعمل باستمرار على بناء قدرات أعضائه عبر دورات تدريبية متخصصة محلياً ودولياً.",
      contentEn: "Balad Alkheir is led by a multidisciplinary team of managers, field workers, and volunteers united by their belief in the organization's mission and their commitment to serving affected communities.\n\nOur team includes experts in management, monitoring, and legal support; agricultural engineers; capacity-building trainers; protection and psychology specialists; and field coordinators based in Al-Fashir and Daira Tawila.\n\nWe believe in diversity and fair gender representation in our team, and we continuously build our members' capacity through specialized training programs locally and internationally.",
    },
    partners: {
      titleAr: "الشركاء", titleEn: "Our Partners",
      contentAr: "نُؤمن في منظمة بلد الخير بأن الشراكات الفاعلة هي مفتاح الأثر المستدام. نعمل مع شبكة متنوعة من الشركاء المحليين والدوليين لخدمة المجتمعات المتأثرة.\n\nتشمل شراكاتنا المفوضية الإنسانية والجهات الحكومية المعنية في شمال دارفور، إضافة إلى منظمات غير حكومية وطنية ودولية تعمل في مجال الإغاثة والتنمية.\n\nنرحب دائماً ببناء شراكات جديدة مع الجهات التي تتقاسم معنا رؤية خدمة الإنسان — سواء في تمويل المشاريع أو تنفيذها أو تقديم الدعم الفني والتدريبي. للتواصل بشأن الشراكات: info@baladalkheir.org",
      contentEn: "At Balad Alkheir we believe effective partnerships are the key to sustainable impact. We work with a diverse network of local and international partners to serve affected communities.\n\nOur partnerships include the Humanitarian Aid Commission and relevant government bodies in North Darfur, as well as national and international non-governmental organizations working in relief and development.\n\nWe always welcome building new partnerships with organizations that share our vision of serving humanity — whether in project funding, implementation, or technical and training support. For partnership inquiries: info@baladalkheir.org",
    },
    faq: {
      titleAr: "الأسئلة الشائعة", titleEn: "FAQ",
      contentAr: "تجدون هنا إجابات لأكثر الأسئلة شيوعاً حول منظمة بلد الخير وأنشطتها. لطرح سؤال آخر يمكنكم مراسلتنا عبر صفحة \"تواصل معنا\".\n\nس: كيف أتبرع للمنظمة؟\nج: يمكنك التبرع عبر الحسابات البنكية والمحافظ الإلكترونية المدرجة في صفحة التبرع، أو عبر روابط الدفع الإلكتروني على الموقع.\n\nس: هل يمكنني التطوع مع المنظمة؟\nج: نعم، نرحب بالمتطوعين في مجالات الإغاثة والتدريب والإعلام. يُرجى تعبئة نموذج التطوع وسنتواصل معك عند توفر فرصة مناسبة.\n\nس: أين تعمل المنظمة؟\nج: مقرنا الرئيسي في الفاشر بشمال دارفور، ولنا مكتب فرعي في دائرة طويلة، ونمتد خدماتنا لعدة مناطق متأثرة بالأزمات.\n\nس: كيف أتأكد من وصول تبرعي للمستفيدين؟\nج: ننشر تقارير دورية عن أنشطتنا ومصاريف الأموال، ويمكنك الاطلاع عليها عبر الموقع أو طلبها بالبريد الإلكتروني.",
      contentEn: "Here you'll find answers to the most common questions about Balad Alkheir and its activities. To ask another question, please reach us through the Contact page.\n\nQ: How can I donate to the organization?\nA: You can donate via the bank accounts and electronic wallets listed on the Donate page, or through the online payment links on the website.\n\nQ: Can I volunteer with the organization?\nA: Yes, we welcome volunteers in relief, training, and media fields. Please fill out the volunteer form and we will contact you when a suitable opportunity arises.\n\nQ: Where does the organization work?\nA: Our headquarters is in Al-Fashir, North Darfur, with a branch office in Daira Tawila, and our services extend to several crisis-affected areas.\n\nQ: How do I ensure my donation reaches beneficiaries?\nA: We publish periodic reports on our activities and spending, which you can view on the website or request via email.",
    },
    volunteer: {
      titleAr: "التطوع", titleEn: "Volunteer",
      contentAr: "التطوع في منظمة بلد الخير فرصة للإسهام في عمل إنساني وتنموي يُحدث أثراً حقيقياً في حياة المستفيدين. نبحث عن متطوعين في مجالات متعددة.\n\nمجالات التطوع المتاحة: الإغاثة الطارئة وتوزيع المساعدات، التدريب المهني وبناء القدرات، الإعلام والتوثيق، إدارة المخيمات، الدعم النفسي والاجتماعي، والترجمة بين العربية والإنجليزية.\n\nللتقديم يُرجى تعبئة نموذج التطوع عبر صفحة \"تواصل معنا\" مع ذكر المجال المفضل وعدد الساعات الأسبوعية المتاحة. سيتواصل معك فريقنا خلال أسبوعين لمناقشة الفرص المتاحة. لا نشترط خبرة سابقة لكل المجالات، لكن نقدّر الالتزام والمسؤولية.",
      contentEn: "Volunteering with Balad Alkheir is an opportunity to contribute to humanitarian and developmental work that makes a real impact on beneficiaries' lives. We are looking for volunteers across multiple fields.\n\nAvailable volunteer areas: emergency relief and aid distribution, vocational training and capacity building, media and documentation, camp management, psychosocial support, and Arabic–English translation.\n\nTo apply, please fill out the volunteer form via the Contact page, mentioning your preferred area and weekly available hours. Our team will contact you within two weeks to discuss available opportunities. We do not require prior experience for all areas, but we value commitment and responsibility.",
    },
    donate: {
      titleAr: "التبرع", titleEn: "Donate",
      contentAr: "تبرعك لمنظمة بلد الخير يصل مباشرةً للمستفيدين ويسهم في إنقاذ الأرواح وإعادة بناء المجتمعات. ندعم الأسر المتأثرة بالكوارث والأزمات في شمال دارفور والمناطق المجاورة.\n\nتوجَّه تبرعاتكم لعدة برامج حسب رغبتكم: الإغاثة الطارئة (غذاء، ماء، مأوى)، التمكين الاقتصادي (مشاريع صغيرة، تدريب مهني)، التعليم (مستلزمات مدرسية، رسوم)، والصحة (تأهيل المرافق الصحية، أدوية).\n\nيمكنكم التبرع عبر التحويل البنكي، المحافظ الإلكترونية، أو روابط الدفع الإلكتروني الآمنة. كل مبلغ يساهم في إحداث فرق، مهما كان صغيراً. للشراكات التمويلية المؤسسية يُرجى التواصل معنا مباشرةً.",
      contentEn: "Your donation to Balad Alkheir reaches beneficiaries directly and helps save lives and rebuild communities. We support families affected by disasters and crises in North Darfur and surrounding areas.\n\nYour donations can be directed to several programs according to your preference: emergency relief (food, water, shelter), economic empowerment (small projects, vocational training), education (school supplies, fees), and health (rehabilitation of health facilities, medicines).\n\nYou can donate via bank transfer, electronic wallets, or secure online payment links. Every amount makes a difference, no matter how small. For institutional funding partnerships, please contact us directly.",
    },
  };

  if ((await db.section.count()) === 0) {
    const sections = Object.entries(sectionContent).map(([slug, data], i) => ({
      name: slug.charAt(0).toUpperCase() + slug.slice(1),
      slug,
      titleAr: data.titleAr,
      titleEn: data.titleEn,
      contentAr: data.contentAr,
      contentEn: data.contentEn,
      isVisible: true,
      sortOrder: i + 1,
    }));
    await db.section.createMany({ data: sections });
    console.log(`✓ Created ${sections.length} sections with full content`);
  }

  // 5b. Program sections — the 5 dedicated program pages also appear as
  // manageable Section rows in the admin "Sections" page. Idempotent:
  // only inserts rows whose slug doesn't already exist.
  const programSections = [
    {
      slug: "humanitarian-response",
      name: "Humanitarian Response",
      titleAr: "الاستجابة الإنسانية",
      titleEn: "Humanitarian Response",
      contentAr:
        "التدخل السريع لإنقاذ الأرواح وتخفيف معاناة المتأثرين بالكوارث والنزاعات. تتدخل المنظمة بشكل سريع ومنظم في حالات الكوارث الطبيعية والنزاعات لتقديم الإغاثة العاجلة للمتأثرين عبر تقييم الاحتياجات الفورية وتوزيع المساعدات الغذائية والمواد غير الغذائية على الأسر النازحة والمتضررة في مختلف ولايات السودان.",
      contentEn:
        "Rapid intervention to save lives and alleviate the suffering of those affected by disasters and conflicts. The organization intervenes rapidly and systematically in natural disasters and conflicts to provide emergency relief through immediate needs assessments and distribution of food and non-food aid to displaced and affected families across multiple Sudanese states.",
    },
    {
      slug: "womens-empowerment",
      name: "Women's Empowerment",
      titleAr: "تمكين المرأة",
      titleEn: "Women's Empowerment",
      contentAr:
        "بناء قدرات المرأة الاقتصادية والاجتماعية لتنتهج حياة كريمة ومستقلة. تعمل المنظمة على بناء قدرات النساء والفتيات في المجالات المهنية والاقتصادية والاجتماعية ليصبحن فاعلات منتجات في أسرهن ومجتمعاتهن، عبر برامج التدريب المهني في الحرف اليدوية والتمويل الصغير والتوعية بحقوق المرأة والصحة الإنجابية.",
      contentEn:
        "Building women's economic and social capacities for a dignified, independent life. The organization builds women's and girls' capacities across vocational, economic, and social fields so they become productive actors in their families and communities, through vocational training in handicrafts, microfinance, and awareness of women's rights and reproductive health.",
    },
    {
      slug: "capacity-building",
      name: "Capacity Building",
      titleAr: "بناء القدرات",
      titleEn: "Capacity Building",
      contentAr:
        "تطوير مهارات الشباب والمؤسسات لقيادة التنمية المستدامة. يعمل البرنامج على تطوير المهارات الفنية والمهنية والقيادية لدى الشباب والعاملين في المؤسسات المحلية، إيماناً بأن الإنسان هو محور التنمية وأداتها، عبر مراكز تدريب معتمدة وورش عمل ميدانية بمنهجية التدريب المبني على الكفاءة (CBT).",
      contentEn:
        "Developing youth and institutional skills to lead sustainable development. The program develops technical, vocational, and leadership skills for youth and local institutional workers, believing that people are both the means and the end of development, through accredited training centers and field workshops using Competency-Based Training (CBT) methodology.",
    },
    {
      slug: "peaceful-coexistence",
      name: "Peaceful Coexistence",
      titleAr: "التعايش السلمي",
      titleEn: "Peaceful Coexistence",
      contentAr:
        "تعزيز التعايش السلمي والتماسك المجتمعي بين مكونات المجتمع. يعمل البرنامج على تعزيز قيم التسامح والحوار والتفاهم بين مكونات المجتمع السوداني المتنوع، عبر آليات الوقاية من النزاع وحل النزاعات وبناء السلام على المستوى المجتمعي، بلجان الحوار المجتمعي ومجالس السلام المحلية وورش التربية على السلام.",
      contentEn:
        "Promoting peaceful coexistence and social cohesion among community groups. The program fosters values of tolerance, dialogue, and understanding among Sudan's diverse communities through conflict prevention, resolution, and community-level peacebuilding, via community dialogue committees, local peace councils, and peace education workshops.",
    },
    {
      slug: "entrepreneurship",
      name: "Entrepreneurship",
      titleAr: "ريادة الأعمال",
      titleEn: "Entrepreneurship",
      contentAr:
        "نشر ثقافة ريادة الأعمال والعمل الحر لدى الشباب. يهدف البرنامج إلى تمكين الشباب والنساء من تأسيس وإدارة مشاريع صغيرة ومتناهية الصغر قابلة للاستمرار والنمو، عبر دورات تدريب ريادة الأعمال وحاضنة الأعمال المتكاملة وصناديق التمويل الصغير وبرامج الإرشاد.",
      contentEn:
        "Spreading entrepreneurship culture and self-employment among youth. The program empowers youth and women to establish and manage sustainable micro and small enterprises through entrepreneurship training bootcamps, an integrated business incubator, microfinance funds, and mentoring programs.",
    },
  ];
  let programSectionsCreated = 0;
  let programHeadersBackfilled = 0;
  for (let i = 0; i < programSections.length; i++) {
    const ps = programSections[i];
    const existing = await db.section.findUnique({ where: { slug: ps.slug }, select: { id: true, headerImage: true } });
    if (!existing) {
      await db.section.create({
        data: {
          name: ps.name,
          slug: ps.slug,
          titleAr: ps.titleAr,
          titleEn: ps.titleEn,
          contentAr: ps.contentAr,
          contentEn: ps.contentEn,
          // Seed the default header image from the hardcoded
          // programs-data.ts heroImage so the public pages have a
          // known-good starting image. Admins can override later
          // from the Sections admin page.
          headerImage: PROGRAMS[ps.slug as keyof typeof PROGRAMS]?.heroImage || null,
          isVisible: true,
          sortOrder: i + 1,
        },
      });
      programSectionsCreated++;
    } else if (!existing.headerImage) {
      // Backfill headerImage on existing rows that don't have one yet
      // (idempotent — only sets it if missing).
      const hero = PROGRAMS[ps.slug as keyof typeof PROGRAMS]?.heroImage;
      if (hero) {
        await db.section.update({
          where: { id: existing.id },
          data: { headerImage: hero },
        });
        programHeadersBackfilled++;
      }
    }
  }
  if (programSectionsCreated > 0) {
    console.log(`✓ Created ${programSectionsCreated} program sections (humanitarian-response, womens-empowerment, capacity-building, peaceful-coexistence, entrepreneurship)`);
  }
  if (programHeadersBackfilled > 0) {
    console.log(`✓ Backfilled ${programHeadersBackfilled} program section header images`);
  }

  // 6. Newsletter subscribers — NO fake addresses are seeded anymore
  //    (subscriber1@example.com… were demo rows that shipped to real
  //    deployments). Real subscribers arrive via the public signup form;
  //    the admin panel starts clean.

  // 7. Notifications
  if ((await db.notification.count()) === 0) {
    await db.notification.createMany({
      data: [
        { type: "SYSTEM", title: "مرحباً بك", message: "تم إعداد لوحة التحكم بنجاح." },
        { type: "INFO", title: "تحديث النظام", message: "تم تحديث نظام الإشعارات للالتقاط اللحظي." },
      ],
    });
    console.log("✓ Created 2 notifications");
  }

  // 8. Settings (including email config + logo + fonts + social visibility)
  if ((await db.setting.count()) === 0) {
    await db.setting.createMany({
      data: [
        { key: "site_name_ar", value: "منظمة بلد الخير للسلام والتنمية", type: "string" },
        { key: "site_name_en", value: "Balad Alkheir For Peace & Development", type: "string" },
        { key: "org_whatsapp", value: "249123456789", type: "string" },
        { key: "org_email", value: "info@baladalkheir.org", type: "string" },
        { key: "items_per_page", value: "12", type: "number" },
        { key: "logo_path", value: "/logo.jpeg", type: "string" },
        { key: "hero_image", value: "/images/hero.jpg", type: "string" },
        { key: "about_image", value: "/images/about.jpg", type: "string" },
        { key: "newsletter_emails", value: JSON.stringify(["info@baladalkheir.org"]), type: "json" },
        { key: "contact_emails", value: JSON.stringify(["info@baladalkheir.org"]), type: "json" },
        { key: "brand_color", value: "#1E6B5C", type: "string" },
        { key: "accent_color", value: "#E89947", type: "string" },
        { key: "session_timeout", value: "10080", type: "number" },
        { key: "login_attempts", value: "10", type: "number" },
        // Font settings — applied to the public website via /api/settings
        { key: "font_primary", value: "Tajawal", type: "string" },            // Arabic body
        { key: "font_display", value: "Reem Kufi", type: "string" },          // Arabic display
        { key: "font_primary_en", value: "Inter", type: "string" },           // English body
        { key: "font_display_en", value: "Poppins", type: "string" },         // English display
        // Appearance — theme + compact mode (rtl mirrors admin locale)
        { key: "theme", value: "light", type: "string" },
        { key: "rtl", value: "true", type: "boolean" },
        { key: "compact_mode", value: "false", type: "boolean" },
        // Security — IP whitelist master switch (off by default)
        { key: "ip_whitelist_enabled", value: "false", type: "boolean" },
        // Social media URLs
        { key: "facebook_url", value: "", type: "string" },
        { key: "twitter_url", value: "", type: "string" },
        { key: "instagram_url", value: "", type: "string" },
        { key: "tiktok_url", value: "", type: "string" },
        { key: "youtube_url", value: "", type: "string" },
        { key: "telegram_url", value: "", type: "string" },
        { key: "whatsapp_url", value: "", type: "string" },
        { key: "linkedin_url", value: "", type: "string" },
        { key: "snapchat_url", value: "", type: "string" },
        { key: "threads_url", value: "", type: "string" },
        { key: "pinterest_url", value: "", type: "string" },
        { key: "discord_url", value: "", type: "string" },
        // Social media visibility (hidden = won't appear on the public site)
        { key: "facebook_visible", value: "true", type: "boolean" },
        { key: "twitter_visible", value: "true", type: "boolean" },
        { key: "instagram_visible", value: "true", type: "boolean" },
        { key: "tiktok_visible", value: "true", type: "boolean" },
        { key: "youtube_visible", value: "true", type: "boolean" },
        { key: "telegram_visible", value: "true", type: "boolean" },
        { key: "whatsapp_visible", value: "true", type: "boolean" },
        { key: "linkedin_visible", value: "true", type: "boolean" },
        { key: "snapchat_visible", value: "true", type: "boolean" },
        { key: "threads_visible", value: "true", type: "boolean" },
        { key: "pinterest_visible", value: "true", type: "boolean" },
        { key: "discord_visible", value: "true", type: "boolean" },
      ],
    });
    console.log("✓ Created settings (email config + logo + fonts + social visibility)");
  }

  // ============================================================
  // 9. RBAC — roles, permissions, assignments
  // ============================================================

  // 9a. Permissions (grouped by module)
  type PermSpec = { name: string; nameAr: string; nameEn: string; module: string; description?: string };
  const permissionSpecs: PermSpec[] = [
    // media
    { name: "media.create",    nameAr: "إضافة وسائط",    nameEn: "Create media",    module: "media",    description: "Upload new photos / videos" },
    { name: "media.read",      nameAr: "عرض الوسائط",    nameEn: "View media",      module: "media",    description: "Browse the media library" },
    { name: "media.update",    nameAr: "تعديل الوسائط",  nameEn: "Update media",    module: "media",    description: "Edit media metadata" },
    { name: "media.delete",    nameAr: "حذف الوسائط",    nameEn: "Delete media",    module: "media",    description: "Soft / hard delete media" },
    { name: "media.publish",   nameAr: "نشر الوسائط",    nameEn: "Publish media",   module: "media",    description: "Toggle publish state" },
    // donations
    { name: "donations.create", nameAr: "إضافة حساب تبرع",  nameEn: "Create donation account", module: "donations" },
    { name: "donations.read",   nameAr: "عرض حسابات التبرع", nameEn: "View donation accounts",  module: "donations" },
    { name: "donations.update", nameAr: "تعديل حسابات التبرع", nameEn: "Update donation accounts", module: "donations" },
    { name: "donations.delete", nameAr: "حذف حسابات التبرع",  nameEn: "Delete donation accounts", module: "donations" },
    // blog
    { name: "blog.create",  nameAr: "إضافة مقال",  nameEn: "Create blog post",  module: "blog" },
    { name: "blog.read",    nameAr: "عرض المقالات", nameEn: "View blog posts",   module: "blog" },
    { name: "blog.update",  nameAr: "تعديل مقال",  nameEn: "Update blog post",  module: "blog" },
    { name: "blog.delete",  nameAr: "حذف مقال",    nameEn: "Delete blog post",  module: "blog" },
    { name: "blog.publish", nameAr: "نشر مقال",    nameEn: "Publish blog post", module: "blog" },
    // sections
    { name: "sections.create", nameAr: "إضافة قسم",  nameEn: "Create section", module: "sections" },
    { name: "sections.read",   nameAr: "عرض الأقسام", nameEn: "View sections",  module: "sections" },
    { name: "sections.update", nameAr: "تعديل قسم",  nameEn: "Update section", module: "sections" },
    { name: "sections.delete", nameAr: "حذف قسم",    nameEn: "Delete section", module: "sections" },
    // admins
    { name: "admins.create", nameAr: "إضافة مشرف",  nameEn: "Create admin", module: "admins" },
    { name: "admins.read",   nameAr: "عرض المشرفين", nameEn: "View admins",  module: "admins" },
    { name: "admins.update", nameAr: "تعديل مشرف",  nameEn: "Update admin", module: "admins" },
    { name: "admins.delete", nameAr: "حذف مشرف",    nameEn: "Delete admin", module: "admins" },
    // newsletter
    { name: "newsletter.read",   nameAr: "عرض النشرة",    nameEn: "View newsletter",      module: "newsletter" },
    { name: "newsletter.create", nameAr: "إضافة مشترك",   nameEn: "Add newsletter subscriber", module: "newsletter" },
    { name: "newsletter.update", nameAr: "تعديل مشترك",   nameEn: "Update newsletter subscriber", module: "newsletter" },
    { name: "newsletter.send",   nameAr: "إرسال النشرة",  nameEn: "Send newsletter",      module: "newsletter" },
    { name: "newsletter.delete", nameAr: "حذف النشرة",    nameEn: "Delete newsletter",    module: "newsletter" },

    { name: "notifications.create", nameAr: "إضافة إشعار",  nameEn: "Create notification", module: "notifications" },
    { name: "notifications.read",   nameAr: "عرض الإشعارات", nameEn: "View notifications",  module: "notifications" },
    { name: "notifications.update", nameAr: "تعديل إشعار",  nameEn: "Update notification", module: "notifications" },
    { name: "notifications.delete", nameAr: "حذف إشعار",    nameEn: "Delete notification", module: "notifications" },
    // settings
    { name: "settings.read",  nameAr: "عرض الإعدادات", nameEn: "View settings",  module: "settings" },
    { name: "settings.update", nameAr: "تعديل الإعدادات", nameEn: "Update settings", module: "settings" },
    // contact
    { name: "contact.read",   nameAr: "عرض رسائل التواصل", nameEn: "View contact messages", module: "contact" },
    { name: "contact.update", nameAr: "تحديث رسائل التواصل", nameEn: "Update contact messages", module: "contact" },
    { name: "contact.delete", nameAr: "حذف رسائل التواصل",  nameEn: "Delete contact messages", module: "contact" },
    // activity
    { name: "activity.read", nameAr: "عرض سجل النشاط", nameEn: "View activity log", module: "activity" },
    // trash
    { name: "trash.read",    nameAr: "عرض المحذوفات",  nameEn: "View trash",     module: "trash" },
    { name: "trash.restore", nameAr: "استرجاع المحذوفات", nameEn: "Restore trash",  module: "trash" },
    { name: "trash.delete",  nameAr: "حذف المحذوفات نهائياً", nameEn: "Delete trash", module: "trash" },
    // roles
    { name: "roles.create", nameAr: "إضافة دور",  nameEn: "Create role", module: "roles" },
    { name: "roles.read",   nameAr: "عرض الأدوار", nameEn: "View roles",   module: "roles" },
    { name: "roles.update", nameAr: "تعديل دور",  nameEn: "Update role", module: "roles" },
    { name: "roles.delete", nameAr: "حذف دور",    nameEn: "Delete role", module: "roles" },
    // permissions
    { name: "permissions.create", nameAr: "إضافة صلاحية",  nameEn: "Create permission", module: "permissions" },
    { name: "permissions.read",   nameAr: "عرض الصلاحيات", nameEn: "View permissions",   module: "permissions" },
    { name: "permissions.update", nameAr: "تعديل صلاحية",  nameEn: "Update permission", module: "permissions" },
    { name: "permissions.delete", nameAr: "حذف صلاحية",    nameEn: "Delete permission", module: "permissions" },
  ];

  // Upsert permissions (idempotent — re-running seed won't duplicate).
  const permBy = new Map<string, string>(); // name → id
  for (const p of permissionSpecs) {
    const rec = await db.permission.upsert({
      where: { name: p.name },
      create: {
        name: p.name,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        module: p.module,
        description: p.description ?? null,
        isActive: true,
      },
      update: {
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        module: p.module,
        description: p.description ?? null,
      },
    });
    permBy.set(p.name, rec.id);
  }
  console.log(`✓ Upserted ${permissionSpecs.length} permissions`);

  // 9b. System roles
  type RoleSpec = { name: string; nameAr: string; nameEn: string; description: string; sortOrder: number; perms: string[] };
  const allPermNames = permissionSpecs.map((p) => p.name);
  const roleSpecs: RoleSpec[] = [
    {
      name: "system_admin",
      nameAr: "مدير النظام",
      nameEn: "System Admin",
      description: "Full system access (system role)",
      sortOrder: 1,
      perms: allPermNames, // ALL permissions
    },
    {
      name: "executive_director",
      nameAr: "المدير التنفيذي",
      nameEn: "Executive Director",
      description: "Full access to all modules",
      sortOrder: 2,
      perms: allPermNames,
    },
    {
      name: "admin",
      nameAr: "مشرف عام",
      nameEn: "Admin",
      description: "General admin access (no roles/permissions management)",
      sortOrder: 3,
      perms: allPermNames.filter(
        (n) => !n.startsWith("roles.") && !n.startsWith("permissions.")
      ),
    },
    {
      name: "media_director",
      nameAr: "مدير المركز الإعلامي",
      nameEn: "Media Director",
      description: "Media center management",
      sortOrder: 4,
      perms: [
        ...["media.create", "media.read", "media.update", "media.delete", "media.publish"],
        ...["blog.create", "blog.read", "blog.update", "blog.delete", "blog.publish"],
        ...["sections.create", "sections.read", "sections.update", "sections.delete"],
        ...["trash.read", "trash.restore", "trash.delete"],
        "activity.read",
      ],
    },
    {
      name: "communications_officer",
      nameAr: "مسؤول الاتصالات",
      nameEn: "Communications Officer",
      description: "Content + communications",
      sortOrder: 5,
      perms: [
        "media.read",
        ...["blog.create", "blog.read", "blog.update", "blog.delete", "blog.publish"],
        "sections.read",
        ...["newsletter.read", "newsletter.create", "newsletter.update", "newsletter.send", "newsletter.delete"],
        ...["notifications.create", "notifications.read", "notifications.update", "notifications.delete"],
        ...["contact.read", "contact.update", "contact.delete"],
        "activity.read",
      ],
    },
    {
      name: "accountant",
      nameAr: "المحاسب",
      nameEn: "Accountant",
      description: "Donations + financial",
      sortOrder: 6,
      perms: [
        ...["donations.create", "donations.read", "donations.update", "donations.delete"],
        "newsletter.read",
        "contact.read",
        "activity.read",
      ],
    },
  ];

  const roleBy = new Map<string, string>(); // name → id
  for (const r of roleSpecs) {
    const rec = await db.role.upsert({
      where: { name: r.name },
      create: {
        name: r.name,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        description: r.description,
        isSystem: true,
        isActive: true,
        sortOrder: r.sortOrder,
      },
      update: {
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        description: r.description,
        isSystem: true,
        sortOrder: r.sortOrder,
      },
    });
    roleBy.set(r.name, rec.id);
  }
  console.log(`✓ Upserted ${roleSpecs.length} system roles`);

  // 9c. Role → Permission assignments (idempotent via upsert on the @@unique)
  let assignedCount = 0;
  for (const r of roleSpecs) {
    const roleId = roleBy.get(r.name)!;
    for (const permName of r.perms) {
      const permissionId = permBy.get(permName);
      if (!permissionId) continue;
      await db.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        create: { roleId, permissionId, assignedBy: "seed" },
        update: {},
      });
      assignedCount += 1;
    }
  }
  console.log(`✓ Assigned ${assignedCount} role-permission pairs`);

  // 9d. Assign `system_admin` role to the default admin
  if (defaultAdminId) {
    const sysRoleId = roleBy.get("system_admin");
    if (sysRoleId) {
      await db.adminRoleAssignment.upsert({
        where: { adminId_roleId: { adminId: defaultAdminId, roleId: sysRoleId } },
        create: { adminId: defaultAdminId, roleId: sysRoleId, assignedBy: "seed" },
        update: {},
      });
      console.log("✓ Assigned system_admin role to default admin");
    }
  }

  console.log("✅ Seed complete!");
}

seed().catch((e) => { console.error("Seed error:", e); process.exit(1); }).finally(async () => { await db.$disconnect(); });
