// Centralized bilingual content for the 5 dedicated program pages.
//
// This module is server-safe (no React, no client-only APIs) so it can be
// imported by both the server route files (for metadata) and the client
// ProgramPage component (for rendering).
//
// Icon names are stored as strings and resolved client-side via
// `lucide-react` named exports — same pattern the gallery page uses.
//
// Each program contains:
//   - slug / titleAr / titleEn / tagline
//   - heroImage (absolute path under /public)
//   - overview paragraphs (Arabic primary + English summary)
//   - 4-6 objectives
//   - 4-6 activities
//   - 3-4 impact stats
//   - 3-4 gallery images with captions
//
// The content reflects the NGO's actual mission in Sudan — emergency relief
// (North Darfur / Al-Fashir), women's vocational training, youth capacity
// building, peacebuilding, and entrepreneurship.

export type ProgramSlug =
  | "humanitarian-response"
  | "womens-empowerment"
  | "capacity-building"
  | "peaceful-coexistence"
  | "entrepreneurship";

export interface ProgramObjective {
  icon: string;
  textAr: string;
  textEn: string;
}

export interface ProgramActivity {
  icon: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
}

export interface ProgramStat {
  value: string;
  labelAr: string;
  labelEn: string;
}

export interface ProgramGalleryImage {
  src: string;
  captionAr: string;
  captionEn: string;
}

export interface ProgramData {
  slug: ProgramSlug;
  titleAr: string;
  titleEn: string;
  taglineAr: string;
  taglineEn: string;
  heroImage: string;
  overviewAr: string[];
  overviewEn: string[];
  objectives: ProgramObjective[];
  activities: ProgramActivity[];
  stats: ProgramStat[];
  galleryImages: ProgramGalleryImage[];
}

export const PROGRAMS: Record<ProgramSlug, ProgramData> = {
  // ============================================================
  // 1. Humanitarian Response — الاستجابة الإنسانية
  // ============================================================
  "humanitarian-response": {
    slug: "humanitarian-response",
    titleAr: "الاستجابة الإنسانية",
    titleEn: "Humanitarian Response",
    taglineAr:
      "التدخل السريع لإنقاذ الأرواح وتخفيف معاناة المتأثرين بالكوارث والنزاعات.",
    taglineEn:
      "Rapid intervention to save lives and alleviate the suffering of those affected by disasters and conflicts.",
    heroImage: "/images/gallery-relief-1.jpg",
    overviewAr: [
      "تُعد الاستجابة الإنسانية أحد أهم مجالات عمل منظمة بلد الخير للسلام والتنمية، حيث تتدخل المنظمة بشكل سريع ومنظم في حالات الكوارث الطبيعية والنزاعات لتقديم الإغاثة العاجلة للمتأثرين. تعمل فرق الميدان على تقييم الاحتياجات الفورية وتوزيع المساعدات الغذائية والمواد غير الغذائية على الأسر النازحة والمتضررة في مختلف ولايات السودان.",
      "تتميز منهجية المنظمة في الاستجابة الإنسانية بالتنسيق المستمر مع المفوضية الإنسانية والجهات الحكومية والمنظمات الشريكة لضمان وصول المساعدات إلى الفئات الأكثر هشاشة دون ازدواجية أو هدر. تشمل الاستجابة توفير المأوى المؤقت والمياه النقية والمرافق الصحية الأساسية والرعاية الصحية الأولية.",
      "تسعى المنظمة إلى تجاوز الإغاثة الطارئة نحو التعافي المبكر من خلال دعم سبل العيش المؤقتة وإعادة تأهيل البنية التحتية الأساسية للمجتمعات المتضررة، تمهيداً لانتقالها إلى مرحلة التنمية المستدامة.",
    ],
    overviewEn: [
      "Humanitarian response is one of the core areas of work at Balad Alkheir for Peace and Development. The organization intervenes rapidly and systematically in cases of natural disasters and conflicts to provide emergency relief to those affected. Field teams conduct immediate needs assessments and distribute food and non-food aid to displaced and affected families across multiple Sudanese states.",
      "The organization coordinates continuously with the Humanitarian Aid Commission, government agencies, and partner organizations to ensure aid reaches the most vulnerable groups without duplication or waste. The response includes temporary shelter, clean water, basic sanitation, and primary healthcare.",
      "The organization seeks to move beyond emergency relief toward early recovery by supporting temporary livelihoods and rehabilitating basic community infrastructure, paving the way for the transition to sustainable development.",
    ],
    objectives: [
      {
        icon: "HandHeart",
        textAr: "تقديم الإغاثة الغذائية وغير الغذائية العاجلة للأسر المتأثرة بالكوارث والنزاعات.",
        textEn:
          "Provide emergency food and non-food relief to families affected by disasters and conflicts.",
      },
      {
        icon: "Tent",
        textAr: "توفير المأوى المؤقت والمواد الأساسية للنازحين والأسر المشردة.",
        textEn:
          "Provide temporary shelter and basic materials for displaced persons and homeless families.",
      },
      {
        icon: "Droplets",
        textAr: "ضمان وصول المياه النقية والخدمات الصحية الأساسية للتجمعات المتأثرة.",
        textEn:
          "Ensure access to clean water and basic sanitation services for affected populations.",
      },
      {
        icon: "ShieldCheck",
        textAr: "حماية الفئات الأكثر هشاشة من الأطفال والنساء وكبار السن.",
        textEn:
          "Protect the most vulnerable groups: children, women, and the elderly.",
      },
      {
        icon: "Handshake",
        textAr: "التنسيق الإنساني الفعال مع الشركاء لتعظيم الأثر وتجنب الازدواجية.",
        textEn:
          "Effective humanitarian coordination with partners to maximize impact and avoid duplication.",
      },
      {
        icon: "Sprout",
        textAr: "دعم التعافي المبكر والانتقال التدريجي من الإغاثة إلى التنمية.",
        textEn:
          "Support early recovery and gradual transition from relief to development.",
      },
    ],
    activities: [
      {
        icon: "Package",
        titleAr: "توزيع السلال الغذائية والمواد الإغاثية",
        titleEn: "Food Baskets & Relief Materials Distribution",
        descAr:
          "توزيع سلال غذائية شهرية تحتوي على المواد الأساسية على الأسر النازحة والمتأثرة، إضافة إلى المواد غير الغذائية كالأغطية والمواقد وأدوات المطبخ.",
        descEn:
          "Monthly distribution of food baskets containing essential staples to displaced and affected families, alongside non-food items such as blankets, stoves, and kitchen kits.",
      },
      {
        icon: "Tent",
        titleAr: "مخيمات الإيواء الطارئة",
        titleEn: "Emergency Shelter Camps",
        descAr:
          "إنشاء وإدارة مخيمات الإيواء المؤقتة للنازحين مع توفير الخدمات الأساسية من مأوى ومياه ومرافق صحية وأمن.",
        descEn:
          "Establishing and managing temporary shelter camps for displaced persons with basic services: shelter, water, sanitation, and security.",
      },
      {
        icon: "Waves",
        titleAr: "الاستجابة للفيضانات والكوارث الطبيعية",
        titleEn: "Flood & Natural Disaster Response",
        descAr:
          "التدخل السريع أثناء الفيضانات الموسمية لتوفير القوارب والمأوى المرتفع والإغاثة الطارئة للمتأثرين في المناطق المنكوبة.",
        descEn:
          "Rapid intervention during seasonal floods to provide boats, elevated shelter, and emergency relief to those affected in disaster-stricken areas.",
      },
      {
        icon: "Droplets",
        titleAr: "خدمات المياه والصرف الصحي",
        titleEn: "Water & Sanitation Services (WASH)",
        descAr:
          "توفير مصادر المياه النقية وتركيب المرافق الصحية في التجمعات النازحة لمنع انتشار الأمراض المعدية.",
        descEn:
          "Providing clean water sources and installing sanitation facilities in displaced gatherings to prevent the spread of infectious diseases.",
      },
      {
        icon: "Stethoscope",
        titleAr: "الفرق الطبية المتنقلة",
        titleEn: "Mobile Medical Teams",
        descAr:
          "إرسال فرق طبية متخصصة إلى المناطق المتضررة لتقديم الرعاية الصحية الأولية وحملات التلقيح والإحالة للحالات الحرجة.",
        descEn:
          "Deploying specialized medical teams to affected areas to provide primary healthcare, vaccination campaigns, and referral for critical cases.",
      },
      {
        icon: "Baby",
        titleAr: "حماية الطفولة والنساء",
        titleEn: "Child & Women Protection",
        descAr:
          "توفير مساحات آمنة للأطفال والنساء في مناطق النزوح مع خدمات الدعم النفسي والاجتماعي والأنشطة الترفيهية.",
        descEn:
          "Providing safe spaces for children and women in displacement areas with psychosocial support services and recreational activities.",
      },
    ],
    stats: [
      {
        value: "+5,000",
        labelAr: "مستفيد من الإغاثة",
        labelEn: "Relief beneficiaries",
      },
      {
        value: "+12",
        labelAr: "حملة إغاثة",
        labelEn: "Relief campaigns",
      },
      {
        value: "+8",
        labelAr: "ولاية مستهدفة",
        labelEn: "Targeted states",
      },
      {
        value: "+200",
        labelAr: "أسرة نازحة مُأواة",
        labelEn: "Sheltered displaced families",
      },
    ],
    galleryImages: [
      {
        src: "/images/gallery-relief-1.jpg",
        captionAr: "توزيع المساعدات الإغاثية في الفاشر",
        captionEn: "Relief aid distribution in Al-Fashir",
      },
      {
        src: "/images/gallery-peace-1.jpg",
        captionAr: "التدخل في مناطق النزوح",
        captionEn: "Intervention in displacement areas",
      },
      {
        src: "/images/gallery-agri.jpg",
        captionAr: "دعم التعافي المبكر وسبل العيش",
        captionEn: "Early recovery and livelihood support",
      },
      {
        src: "/images/gallery-empower-1.jpg",
        captionAr: "أنشطة الإغاثة الموسمية",
        captionEn: "Seasonal relief activities",
      },
    ],
  },

  // ============================================================
  // 2. Women's Empowerment — تمكين المرأة
  // ============================================================
  "womens-empowerment": {
    slug: "womens-empowerment",
    titleAr: "تمكين المرأة",
    titleEn: "Women's Empowerment",
    taglineAr:
      "بناء قدرات المرأة الاقتصادية والاجتماعية لتنتهج حياة كريمة ومستقلة.",
    taglineEn:
      "Building women's economic and social capacities for a dignified, independent life.",
    heroImage: "/images/gallery-empower-1.jpg",
    overviewAr: [
      "تعتبر منظمة بلد الخير تمكين المرأة ركيزة أساسية لتحقيق التنمية المجتمعية المستدامة، إذ تعمل على بناء قدرات النساء والفتيات في المجالات المهنية والاقتصادية والاجتماعية ليصبحن فاعلات منتجات في أسرهن ومجتمعاتهن. تنطلق المنظمة من قناعة بأن تمكين المرأة هو تمكين للمجتمع بأسره.",
      "تقدم المنظمة برامج متكاملة تشمل محو الأمية الوظيفي، والتدريب المهني في الحرف اليدوية والخياطة والتجميل وإنتاج الأغذية، والتمويل الصغير للمشاريع الإنتاجية، إضافة إلى التوعية بحقوق المرأة والصحة الإنجابية. تستهدف هذه البرامج النساء والأرامل والمطلقات والنازحات من ربّات الأسر.",
      "تتبنى المنظمة منهجية التمكين الاقتصادي عبر تكوين التعاونيات النسوية وروابط الحرفيات لتعزيز قدرة النساء على التسويق الجماعي والوصول إلى الأسواق المحلية والإقليمية، مما يضمن استدامة الدخل ويرفع من مكانة المرأة الاقتصادية والاجتماعية.",
    ],
    overviewEn: [
      "Balad Alkheir considers women's empowerment a cornerstone of sustainable community development, building women's and girls' capacities to become productive actors in their families and communities. The organization believes that empowering a woman means empowering an entire society.",
      "The organization offers integrated programs including functional literacy, vocational training in handicrafts, sewing, cosmetology, and food production, microfinance for productive projects, alongside awareness of women's rights and reproductive health. These programs target women, widows, divorcees, and displaced female heads of households.",
      "The economic empowerment methodology includes forming women's cooperatives and artisan networks to strengthen collective marketing and access to local and regional markets, ensuring sustainable income and elevating women's economic and social standing.",
    ],
    objectives: [
      {
        icon: "Users",
        textAr: "تعزيز القدرات المهنية والاقتصادية للنساء والفتيات.",
        textEn:
          "Enhance women's and girls' vocational and economic capacities.",
      },
      {
        icon: "BookOpen",
        textAr: "محو الأمية الوظيفي وتعليم المهارات الحياتية الأساسية.",
        textEn:
          "Functional literacy and basic life-skills education.",
      },
      {
        icon: "Coins",
        textAr: "توفير التمويل الصغير للمشاريع الإنتاجية النسوية.",
        textEn:
          "Provide microfinance for women's productive projects.",
      },
      {
        icon: "Scale",
        textAr: "حماية حقوق المرأة وتعزيز مشاركتها في صناعة القرار.",
        textEn:
          "Protect women's rights and enhance their participation in decision-making.",
      },
      {
        icon: "Handshake",
        textAr: "تكوين التعاونيات النسوية لتعزيز التسويق الجماعي.",
        textEn:
          "Form women's cooperatives for collective marketing.",
      },
      {
        icon: "HeartHandshake",
        textAr: "دعم الأرامل والمطلقات وربات الأسر النازحات.",
        textEn:
          "Support widows, divorcees, and displaced female heads of households.",
      },
    ],
    activities: [
      {
        icon: "Scissors",
        titleAr: "مراكز تدريب الحرف اليدوية",
        titleEn: "Handicraft Training Centers",
        descAr:
          "إنشاء مراكز لتدريب النساء على الخياطة والتطريز والتجميل وإنتاج الأغذية مع توفير الأدوات والمعدات اللازمة لبدء العمل الحر.",
        descEn:
          "Establishing centers to train women in sewing, embroidery, cosmetology, and food production, providing the tools and equipment needed to start self-employment.",
      },
      {
        icon: "BookOpen",
        titleAr: "برامج محو الأمية الوظيفي",
        titleEn: "Functional Literacy Programs",
        descAr:
          "تنظيم فصول محو الأمية الموجهة للنساء الكبيرات باستخدام منهجيات تعليم الكبار التشاركية المرتبطة بالحياة اليومية.",
        descEn:
          "Organizing literacy classes for adult women using participatory adult-education methodologies connected to daily life.",
      },
      {
        icon: "Coins",
        titleAr: "صناديق التمويل الصغير",
        titleEn: "Microfinance Funds",
        descAr:
          "تقديم قروض صغيرة ميسرة لربات الأسر لبدء مشاريع إنتاجية صغيرة مع تدريب على الإدارة المالية والتسويق.",
        descEn:
          "Providing affordable microloans to female heads of households to start small productive projects, with training in financial management and marketing.",
      },
      {
        icon: "Store",
        titleAr: "التعاونيات النسوية التسويقية",
        titleEn: "Women's Marketing Cooperatives",
        descAr:
          "تكوين تعاونيات لتسويق المنتجات الحرفية والغذائية للنساء وتسهيل الوصول إلى الأسواق المحلية والمعارض.",
        descEn:
          "Forming cooperatives to market women's handicraft and food products, facilitating access to local markets and exhibitions.",
      },
      {
        icon: "HeartPulse",
        titleAr: "التوعية بحقوق المرأة والصحة الإنجابية",
        titleEn: "Women's Rights & Reproductive Health Awareness",
        descAr:
          "تنفيذ ورش توعية حول حقوق المرأة القانونية والصحة الإنجابية ومكافحة العنف القائم على النوع.",
        descEn:
          "Conducting awareness workshops on women's legal rights, reproductive health, and combating gender-based violence.",
      },
      {
        icon: "HeartHandshake",
        titleAr: "برامج الدعم النفسي للناجيات",
        titleEn: "Psychosocial Support for Survivors",
        descAr:
          "تقديم خدمات الدعم النفسي والاستشارة للنساء الناجيات من العنف والصدمات في بيئة آمنة وسرية.",
        descEn:
          "Providing psychosocial support and counseling services for women survivors of violence and trauma in a safe, confidential environment.",
      },
    ],
    stats: [
      {
        value: "+1,200",
        labelAr: "امرأة مستفيدة",
        labelEn: "Women beneficiaries",
      },
      {
        value: "+15",
        labelAr: "مركز تدريب نسوي",
        labelEn: "Women training centers",
      },
      {
        value: "+350",
        labelAr: "قرض صغير مُمنوح",
        labelEn: "Microloans granted",
      },
      {
        value: "+25",
        labelAr: "تعاونية نسوية",
        labelEn: "Women's cooperatives",
      },
    ],
    galleryImages: [
      {
        src: "/images/gallery-empower-1.jpg",
        captionAr: "ورش تدريب الحرف اليدوية للنساء",
        captionEn: "Women's handicraft training workshops",
      },
      {
        src: "/images/gallery-agri.jpg",
        captionAr: "مشاريع إنتاج الأغذية النسوية",
        captionEn: "Women's food production projects",
      },
      {
        src: "/images/gallery-training-1.jpg",
        captionAr: "برامج محو الأمية الوظيفي",
        captionEn: "Functional literacy programs",
      },
      {
        src: "/images/gallery-relief-1.jpg",
        captionAr: "دعم النساء النازحات",
        captionEn: "Supporting displaced women",
      },
    ],
  },

  // ============================================================
  // 3. Capacity Building — بناء القدرات
  // ============================================================
  "capacity-building": {
    slug: "capacity-building",
    titleAr: "بناء القدرات",
    titleEn: "Capacity Building",
    taglineAr:
      "تطوير مهارات الشباب والمؤسسات لقيادة التنمية المستدامة.",
    taglineEn:
      "Developing youth and institutional skills to lead sustainable development.",
    heroImage: "/images/gallery-training-1.jpg",
    overviewAr: [
      "يعمل برنامج بناء القدرات في منظمة بلد الخير على تطوير المهارات الفنية والمهنية والقيادية لدى الشباب والعاملين في المؤسسات المحلية، إيماناً بأن الإنسان هو محور التنمية وأداتها. يهدف البرنامج إلى إعداد كوادر مؤهلة قادرة على قيادة التغيير الإيجابي في مجتمعاتها.",
      "تشمل البرامج التدريبية مجالات متعددة منها التدريب المهني والتقني، ومحو الأمية الرقمية، وريادة الأعمال، والقيادة وإدارة المشاريع، والسلام وبناء المجتمع. تُنفذ هذه البرامج عبر مراكز تدريب معتمدة وورش عمل ميدانية بأساليب تعليمية تشاركية.",
      "تتبنى المنظمة منهجية التدريب المبني على الكفاءة (CBT) مع متابعة ما بعد التدريب لتقييم الأثر وتقديم الدعم الفني للمتدربين في مشاريعهم الإنتاجية وفرص العمل الحر، ضماناً لاستمرارية تطبيق المهارات المكتسبة.",
    ],
    overviewEn: [
      "The Capacity Building Program develops technical, vocational, and leadership skills for youth and local institutional workers, believing that people are both the means and the end of development. The program aims to prepare qualified cadres capable of leading positive change in their communities.",
      "Training programs cover multiple fields including vocational and technical training, digital literacy, entrepreneurship, leadership and project management, and peace and community building. These are delivered through accredited training centers and field workshops using participatory learning methodologies.",
      "The organization adopts Competency-Based Training (CBT) methodology with post-training follow-up to evaluate impact and provide technical support to trainees in their productive projects and self-employment opportunities, ensuring the sustained application of acquired skills.",
    ],
    objectives: [
      {
        icon: "GraduationCap",
        textAr: "تطوير المهارات المهنية والتقنية للشباب.",
        textEn:
          "Develop vocational and technical skills for youth.",
      },
      {
        icon: "Laptop",
        textAr: "نشر محو الأمية الرقمية وتكنولوجيا المعلومات.",
        textEn:
          "Promote digital literacy and information technology skills.",
      },
      {
        icon: "Crown",
        textAr: "إعداد قيادات شبابية قادرة على إدارة المبادرات المجتمعية.",
        textEn:
          "Prepare youth leaders capable of managing community initiatives.",
      },
      {
        icon: "Building2",
        textAr: "دعم المؤسسات المحلية في تطوير أدائها الإداري والفني.",
        textEn:
          "Support local institutions in developing their administrative and technical performance.",
      },
      {
        icon: "Briefcase",
        textAr: "تأهيل المتدربين لسوق العمل وفرص العمل الحر.",
        textEn:
          "Qualify trainees for the labor market and self-employment.",
      },
      {
        icon: "Award",
        textAr: "اعتماد منهجية التدريب المبني على الكفاءة (CBT).",
        textEn:
          "Adopt Competency-Based Training (CBT) methodology.",
      },
    ],
    activities: [
      {
        icon: "Wrench",
        titleAr: "مراكز التدريب المهني والتقني",
        titleEn: "Vocational & Technical Training Centers",
        descAr:
          "تشغيل مراكز تدريب في الكهرباء والسباكة واللحام والصيانة والإلكترونيات بشهادات مهنية معتمدة وفرص تشغيل بعد التخرج.",
        descEn:
          "Operating training centers in electricity, plumbing, welding, maintenance, and electronics with accredited vocational certificates and post-graduation employment opportunities.",
      },
      {
        icon: "Laptop",
        titleAr: "ورش محو الأمية الرقمية",
        titleEn: "Digital Literacy Workshops",
        descAr:
          "تنظيم دورات في الحاسوب والإنترنت والتطبيقات المكتبية للشباب والكوادر المحلية لتمكينهم من الانخراط في الاقتصاد الرقمي.",
        descEn:
          "Organizing courses in computers, internet, and office applications for youth and local cadres to enable their integration into the digital economy.",
      },
      {
        icon: "Crown",
        titleAr: "برامج تطوير القيادة الشبابية",
        titleEn: "Youth Leadership Development Programs",
        descAr:
          "تدريب الشباب على القيادة وإدارة الفريق والتطوع واتخاذ القرار وصناعة المبادرات المجتمعية المؤثرة.",
        descEn:
          "Training youth in leadership, team management, volunteering, decision-making, and launching impactful community initiatives.",
      },
      {
        icon: "GraduationCap",
        titleAr: "تدريب المدربين (ToT)",
        titleEn: "Training of Trainers (ToT)",
        descAr:
          "إعداد كوادر تدريبية محلية معتمدة لضمان استدامة البرامج التدريبية دون الاعتماد الدائم على مدربين خارجيين.",
        descEn:
          "Preparing accredited local training cadres to ensure the sustainability of training programs without permanent reliance on external trainers.",
      },
      {
        icon: "Building2",
        titleAr: "الدعم الفني للمؤسسات المحلية",
        titleEn: "Technical Support for Local Organizations",
        descAr:
          "تقديم الاستشارات والدورات المتخصصة في الإدارة المالية وإدارة المشاريع والمتابعة والتقييم للمؤسسات الأهلية الناشئة.",
        descEn:
          "Providing specialized consulting and courses in financial management, project management, and monitoring & evaluation for emerging civil society organizations.",
      },
      {
        icon: "Users",
        titleAr: "التدريب على مهارات الحياة والسلام",
        titleEn: "Life Skills & Peace Training",
        descAr:
          "تنظيم ورش في مهارات التواصل وحل النزاعات والتفاوض والعمل الجماعي والتفكير النقدي.",
        descEn:
          "Organizing workshops in communication, conflict resolution, negotiation, teamwork, and critical thinking.",
      },
    ],
    stats: [
      {
        value: "+3,000",
        labelAr: "متدرب مستفيد",
        labelEn: "Trainees",
      },
      {
        value: "+20",
        labelAr: "دورة تدريبية",
        labelEn: "Training courses",
      },
      {
        value: "+45",
        labelAr: "مدرب معتمد",
        labelEn: "Certified trainers",
      },
      {
        value: "+70%",
        labelAr: "نسبة التوظيف بعد التدريب",
        labelEn: "Post-training employment rate",
      },
    ],
    galleryImages: [
      {
        src: "/images/gallery-training-1.jpg",
        captionAr: "ورش التدريب المهني للشباب",
        captionEn: "Youth vocational training workshops",
      },
      {
        src: "/images/gallery-empower-1.jpg",
        captionAr: "تدريب الكوادر المحلية",
        captionEn: "Local cadre training",
      },
      {
        src: "/images/gallery-agri.jpg",
        captionAr: "التدريب على المشاريع الإنتاجية",
        captionEn: "Productive project training",
      },
      {
        src: "/images/gallery-peace-1.jpg",
        captionAr: "ورش مهارات الحياة والسلام",
        captionEn: "Life skills and peace workshops",
      },
    ],
  },

  // ============================================================
  // 4. Peaceful Coexistence — التعايش السلمي
  // ============================================================
  "peaceful-coexistence": {
    slug: "peaceful-coexistence",
    titleAr: "التعايش السلمي",
    titleEn: "Peaceful Coexistence",
    taglineAr:
      "تعزيز التماسك المجتمعي وبناء ثقافة الحوار والسلام بين المكونات.",
    taglineEn:
      "Promoting social cohesion and building a culture of dialogue and peace among communities.",
    heroImage: "/images/gallery-peace-1.jpg",
    overviewAr: [
      "يعمل برنامج التعايش السلمي في منظمة بلد الخير على تعزيز قيم التسامح والحوار والتفاهم بين مكونات المجتمع السوداني المتنوع، عبر آليات الوقاية من النزاع وحل النزاعات وبناء السلام على المستوى المجتمعي. ينطلق البرنامج من قناعة بأن السلام العادل والمستدام شرط أساسي لتحقيق التنمية.",
      "ينفذ البرنامج لجان الحوار المجتمعي ومجالس السلام المحلية التي تضم القادة التقليديين والدينيين والنساء والشباب، للوساطة في النزاعات المحلية ومعالجة الأسباب الجذرية للخلافات. كما يُعنى البرنامج بإدماج النساء والشباب في عمليات صنع السلام على المستوى المحلي.",
      "يتبنى البرنامج منهجية التربية على السلام من خلال المناهج التدريبية الموجهة للمدارس والمساجد ومراكز الشباب، إضافة إلى الحملات الإعلامية والتثقيفية التي تنشر ثقافة التسامح ونبذ الكراهية وقبول الآخر المختلف.",
    ],
    overviewEn: [
      "The Peaceful Coexistence Program promotes values of tolerance, dialogue, and understanding among Sudan's diverse communities through conflict prevention, resolution, and community-level peacebuilding. The program is grounded in the conviction that just and sustainable peace is a prerequisite for development.",
      "The program implements community dialogue committees and local peace councils that include traditional and religious leaders, women, and youth for mediating local conflicts and addressing their root causes. It also focuses on integrating women and youth into local peace processes.",
      "The program adopts peace education methodology through training curricula for schools, mosques, and youth centers, alongside media and awareness campaigns that spread a culture of tolerance, reject hatred, and embrace the acceptance of others.",
    ],
    objectives: [
      {
        icon: "Heart",
        textAr: "تعزيز قيم التسامح وقبول الآخر بين المكونات.",
        textEn:
          "Promote values of tolerance and acceptance of others among communities.",
      },
      {
        icon: "Handshake",
        textAr: "الوقاية من النزاعات وحلها بآليات مجتمعية محلية.",
        textEn:
          "Prevent and resolve conflicts through local community mechanisms.",
      },
      {
        icon: "Users",
        textAr: "تمكين النساء والشباب في صناعة السلام المحلي.",
        textEn:
          "Empower women and youth in local peacebuilding.",
      },
      {
        icon: "MessageCircle",
        textAr: "نشر ثقافة الحوار ونبذ الكراهية والعنف.",
        textEn:
          "Spread a culture of dialogue and reject hatred and violence.",
      },
      {
        icon: "ShieldCheck",
        textAr: "دعم المصالحة المجتمعية وإعادة الإدماج.",
        textEn:
          "Support community reconciliation and reintegration.",
      },
      {
        icon: "GraduationCap",
        textAr: "تفعيل التربية على السلام في المؤسسات التعليمية والدينية.",
        textEn:
          "Activate peace education in educational and religious institutions.",
      },
    ],
    activities: [
      {
        icon: "Users",
        titleAr: "لجان الحوار المجتمعي",
        titleEn: "Community Dialogue Committees",
        descAr:
          "تشكيل لجان محلية متعددة المكونات للحوار حول القضايا الخلافية ووضع حلول توافقية مستدامة تحترم تنوع المجتمع.",
        descEn:
          "Forming multi-component local committees for dialogue around divisive issues and developing sustainable consensus solutions that respect community diversity.",
      },
      {
        icon: "Scale",
        titleAr: "مجالس السلام المحلية",
        titleEn: "Local Peace Councils",
        descAr:
          "إنشاء مجالس سلام تضم القادة التقليديين والدينيين للوساطة في النزاعات المحلية وإبرام اتفاقيات المصالحة العادلة.",
        descEn:
          "Establishing peace councils bringing together traditional and religious leaders to mediate local conflicts and conclude just reconciliation agreements.",
      },
      {
        icon: "BookOpen",
        titleAr: "ورش التربية على السلام",
        titleEn: "Peace Education Workshops",
        descAr:
          "تنظيم ورش تدريبية في المدارس ومراكز الشباب حول ثقافة السلام ونبذ العنف وحل النزاعات سلمياً وقبول التنوع.",
        descEn:
          "Organizing training workshops in schools and youth centers on peace culture, rejecting violence, peaceful conflict resolution, and embracing diversity.",
      },
      {
        icon: "Megaphone",
        titleAr: "الحملات الإعلامية للتسامح",
        titleEn: "Tolerance Media Campaigns",
        descAr:
          "إطلاق حملات إذاعية ومسرحية واجتماعية لنشر قيم التعايش والتسامح وقبول التنوع والتعريف بحقوق المواطنة.",
        descEn:
          "Launching radio, theatrical, and social campaigns to spread values of coexistence, tolerance, embracing diversity, and awareness of citizenship rights.",
      },
      {
        icon: "Users",
        titleAr: "برامج إدماج النساء والشباب في السلام",
        titleEn: "Women & Youth Peace Integration Programs",
        descAr:
          "تدريب النساء والشباب على مهارات الوساطة والتفاوض وصناعة السلام المحلي وتمكينهم من المشاركة الفاعلة في لجان السلام.",
        descEn:
          "Training women and youth in mediation, negotiation, and local peacebuilding skills, empowering their active participation in peace committees.",
      },
      {
        icon: "Handshake",
        titleAr: "المصالحة المجتمعية وإعادة الإدماج",
        titleEn: "Community Reconciliation & Reintegration",
        descAr:
          "تنظيم جلسات المصالحة بين المجتمعات المتنازعة وإعادة إدماج المتأثرين بالنزاعات في مجتمعاتهم الأصلية بأمان.",
        descEn:
          "Organizing reconciliation sessions between conflicting communities and safely reintegrating those affected by conflicts into their original communities.",
      },
    ],
    stats: [
      {
        value: "+40",
        labelAr: "لجنة حوار مجتمعي",
        labelEn: "Community dialogue committees",
      },
      {
        value: "+15",
        labelAr: "اتفاقية مصالحة",
        labelEn: "Reconciliation agreements",
      },
      {
        value: "+10,000",
        labelAr: "مستفيد من برامج السلام",
        labelEn: "Peace program beneficiaries",
      },
      {
        value: "+25",
        labelAr: "مجلس سلام محلي",
        labelEn: "Local peace councils",
      },
    ],
    galleryImages: [
      {
        src: "/images/gallery-peace-1.jpg",
        captionAr: "لجان الحوار المجتمعي",
        captionEn: "Community dialogue committees",
      },
      {
        src: "/images/gallery-empower-1.jpg",
        captionAr: "إدماج النساء في صناعة السلام",
        captionEn: "Women's integration in peacebuilding",
      },
      {
        src: "/images/gallery-training-1.jpg",
        captionAr: "ورش التربية على السلام",
        captionEn: "Peace education workshops",
      },
      {
        src: "/images/gallery-relief-1.jpg",
        captionAr: "الاستجابة في مناطق ما بعد النزاع",
        captionEn: "Response in post-conflict areas",
      },
    ],
  },

  // ============================================================
  // 5. Entrepreneurship — ريادة الأعمال
  // ============================================================
  entrepreneurship: {
    slug: "entrepreneurship",
    titleAr: "ريادة الأعمال",
    titleEn: "Entrepreneurship",
    taglineAr:
      "نشر ثقافة ريادة الأعمال ودعم الشباب لإطلاق مشاريعهم الخاصة.",
    taglineEn:
      "Spreading entrepreneurship culture and supporting youth to launch their own ventures.",
    heroImage: "/images/gallery-agri.jpg",
    overviewAr: [
      "يهدف برنامج ريادة الأعمال في منظمة بلد الخير إلى نشر ثقافة العمل الحر وريادة الأعمال لدى الشباب والنساء، وتزويدهم بالمهارات والمعارف والأدوات اللازمة لتأسيس وإدارة مشاريع صغيرة ومتناهية الصغر قابلة للاستمرار والنمو. ينطلق البرنامج من رؤية تُعدّ ريادة الأعمال محركاً أساسياً لخلق فرص العمل وتحقيق الاستقلال الاقتصادي.",
      "يقدم البرنامج حزمة متكاملة من الخدمات تشمل التدريب على مهارات ريادة الأعمال وإعداد خطط العمل والوصول إلى التمويل الصغير، إضافة إلى خدمات الإرشاد وربط رواد الأعمال المبتدئين بمرشدين من ذوي الخبرة في القطاع الخاص.",
      "تتبنى المنظمة منهجية الحاضنة المتكاملة من خلال توفير مساحات العمل المشتركة والاستشارات القانونية والمالية والتسويقية، مع التركيز على القطاعات الإنتاجية الواعدة كالزراعة والصناعات الغذائية والحرف اليدوية والخدمات الرقمية.",
    ],
    overviewEn: [
      "The Entrepreneurship Program spreads self-employment and entrepreneurship culture among youth and women, equipping them with the skills, knowledge, and tools needed to establish and manage sustainable micro and small enterprises. The program is grounded in the vision that entrepreneurship is a key driver of job creation and economic independence.",
      "The program offers an integrated package of services including entrepreneurship skills training, business plan development, and microfinance access, alongside mentoring services that link novice entrepreneurs with experienced private-sector mentors.",
      "The organization adopts an integrated incubator methodology through co-working spaces and legal, financial, and marketing consulting, focusing on promising productive sectors such as agriculture, food industries, handicrafts, and digital services.",
    ],
    objectives: [
      {
        icon: "Rocket",
        textAr: "نشر ثقافة ريادة الأعمال في صفوف الشباب والنساء.",
        textEn:
          "Spread entrepreneurship culture among youth and women.",
      },
      {
        icon: "FileText",
        textAr: "تأهيل رواد الأعمال لإعداد خطط عمل قابلة للتنفيذ.",
        textEn:
          "Qualify entrepreneurs to develop actionable business plans.",
      },
      {
        icon: "Coins",
        textAr: "تيسير الوصول إلى التمويل الصغير للمشاريع الناشئة.",
        textEn:
          "Facilitate access to microfinance for emerging projects.",
      },
      {
        icon: "Lightbulb",
        textAr: "تقديم الإرشاد والاستشارات المتخصصة لرواد الأعمال.",
        textEn:
          "Provide specialized mentoring and consulting for entrepreneurs.",
      },
      {
        icon: "Building2",
        textAr: "دعم الحاضنات ومساحات العمل المشتركة.",
        textEn:
          "Support business incubators and co-working spaces.",
      },
      {
        icon: "Sprout",
        textAr: "تعزيز القطاعات الإنتاجية الواعدة كالزراعة والصناعات الغذائية.",
        textEn:
          "Strengthen promising productive sectors like agriculture and food industries.",
      },
    ],
    activities: [
      {
        icon: "Rocket",
        titleAr: "دورات تدريب ريادة الأعمال (Bootcamps)",
        titleEn: "Entrepreneurship Training Bootcamps",
        descAr:
          "تنظيم دورات مكثفة لتعليم مهارات ريادة الأعمال وإعداد خطط العمل وتحليل السوق وإدارة المخاطر والتمويل.",
        descEn:
          "Organizing intensive bootcamps teaching entrepreneurship skills, business plan development, market analysis, risk management, and finance.",
      },
      {
        icon: "Building2",
        titleAr: "حاضنة الأعمال المتكاملة",
        titleEn: "Integrated Business Incubator",
        descAr:
          "توفير مساحات عمل مشتركة مع استشارات قانونية ومالية وتسويقية للمشاريع الناشئة في مرحلة التأسيس والنمو الأولي.",
        descEn:
          "Providing co-working spaces with legal, financial, and marketing consulting for emerging projects in the founding and early-growth stages.",
      },
      {
        icon: "Coins",
        titleAr: "صناديق التمويل الصغير للشباب",
        titleEn: "Youth Microfinance Funds",
        descAr:
          "تقديم تمويل صغير ميسر للشباب لبدء مشاريعهم الإنتاجية مع متابعة فنية دورية لضمان استمرارية المشروع ونموه.",
        descEn:
          "Providing affordable microfinancing to youth to start productive projects, with regular technical follow-up to ensure project continuity and growth.",
      },
      {
        icon: "UserCheck",
        titleAr: "برنامج الإرشاد لرواد الأعمال",
        titleEn: "Entrepreneur Mentoring Program",
        descAr:
          "ربط رواد الأعمال المبتدئين بمرشدين من رواد الأعمال الناجحين وأصحاب الخبرة لنقل المعرفة والخبرات العملية.",
        descEn:
          "Linking novice entrepreneurs with successful entrepreneurs and experienced professionals to transfer knowledge and practical expertise.",
      },
      {
        icon: "Store",
        titleAr: "معارض ومنتديات رواد الأعمال",
        titleEn: "Entrepreneur Exhibitions & Forums",
        descAr:
          "تنظيم معارض لعرض المنتجات الناشئة وفرص التعاقد وتبادل الخبرات بين رواد الأعمال والوصول إلى المستهلكين.",
        descEn:
          "Organizing exhibitions to showcase emerging products, contracting opportunities, and experience exchange among entrepreneurs and access to consumers.",
      },
      {
        icon: "Sprout",
        titleAr: "دعم المشاريع الزراعية والغذائية",
        titleEn: "Agriculture & Food Project Support",
        descAr:
          "تقديم الدعم الفني والتمويلي للمشاريع الزراعية الصغيرة والصناعات الغذائية التحويلية لتحقيق القيمة المضافة وخلق فرص العمل.",
        descEn:
          "Providing technical and financial support for small agricultural projects and food processing industries to achieve value addition and create jobs.",
      },
    ],
    stats: [
      {
        value: "+450",
        labelAr: "رائد أعمال مُدرّب",
        labelEn: "Trained entrepreneurs",
      },
      {
        value: "+120",
        labelAr: "مشروع صغير مموّل",
        labelEn: "Funded small projects",
      },
      {
        value: "+8",
        labelAr: "دفعة ريادة أعمال",
        labelEn: "Entrepreneurship cohorts",
      },
      {
        value: "+60%",
        labelAr: "نسبة استمرارية المشاريع",
        labelEn: "Project survival rate",
      },
    ],
    galleryImages: [
      {
        src: "/images/gallery-agri.jpg",
        captionAr: "المشاريع الزراعية الإنتاجية",
        captionEn: "Productive agricultural projects",
      },
      {
        src: "/images/gallery-empower-1.jpg",
        captionAr: "الحرف اليدوية كأعمال صغيرة",
        captionEn: "Handicrafts as small businesses",
      },
      {
        src: "/images/gallery-training-1.jpg",
        captionAr: "تدريب رواد الأعمال",
        captionEn: "Entrepreneur training",
      },
      {
        src: "/images/gallery-relief-1.jpg",
        captionAr: "المشاريع الإغاثية الإنتاجية",
        captionEn: "Productive relief projects",
      },
    ],
  },
};

// Ordered list of program slugs — used by the navbar dropdown,
// the footer programs list, and the mobile menu.
export const PROGRAM_LIST: ProgramSlug[] = [
  "humanitarian-response",
  "womens-empowerment",
  "capacity-building",
  "peaceful-coexistence",
  "entrepreneurship",
];

// ============================================================
// Metadata helper — used by each program route's server component
// to build a bilingual <title> + description. Lives here (not in
// program-page.tsx) so server components can import it directly
// — `program-page.tsx` is a client component, so any function
// exported from it would be client-only and Next.js refuses to
// call client functions from the server.
// ============================================================
export function buildProgramMetadata(slug: ProgramSlug): {
  title: string;
  description: string;
} {
  const data = PROGRAMS[slug];
  return {
    title: `${data.titleAr} | ${data.titleEn} - منظمة بلد الخير`,
    description: `${data.taglineAr} ${data.taglineEn}`,
  };
}

// ============================================================
// LOCALIZED metadata helper — single-language per visitor.
// Returns the program's title + tagline in ONE language (the
// visitor's saved locale, resolved server-side from the cookie).
// The title is SHORT (no branding) so the root layout's template
// renders it as "برنامج | بلد الخير" / "Program | Balad Alkheir".
// The legacy bilingual export above is kept for backward compat.
// ============================================================
export function buildProgramMetadataLocalized(
  slug: ProgramSlug,
  locale: "ar" | "en"
): {
  title: string;
  description: string;
} {
  const data = PROGRAMS[slug];
  return locale === "en"
    ? {
        title: data.titleEn,
        description: data.taglineEn,
      }
    : {
        title: data.titleAr,
        description: data.taglineAr,
      };
}
