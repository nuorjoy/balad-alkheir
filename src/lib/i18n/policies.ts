// Comprehensive Privacy Policy & Terms of Service content (bilingual)
// Covers: photos of beneficiaries/children/training, donations, contact data, cookies.

/** One numbered section of a policy document. */
export interface PolicySection {
  heading: string;
  body: string;
}

/** A full policy document (title, lastUpdated, intro, sections). */
export interface PolicyDocument {
  title: string;
  lastUpdated: string;
  intro: string;
  sections: readonly PolicySection[];
}

export const policies = {
  ar: {
    privacy: {
      title: "سياسة الخصوصية",
      lastUpdated: "آخر تحديث: يناير 2025",
      intro:
        "تحترم منظمة بلد الخير للسلام والتنمية خصوصية زوار موقعها الإلكتروني وتلتزم بحماية البيانات الشخصية. توضح هذه السياسة كيف نجمع البيانات ونستخدمها ونحميها عند زيارتك لموقعنا أو تواصلك معنا.",
      sections: [
        {
          heading: "1. البيانات التي نجمعها",
          body:
            "نجمع نوعين من البيانات:\n\nالبيانات التي تقدمها طوعاً: عند ملء نموذج التواصل (الاسم، رقم الهاتف/واتساب، البريد الإلكتروني، روابط التواصل الاجتماعي، الموضوع، الرسالة) أو الاشتراك في النشرة البريدية (البريد الإلكتروني).\n\nالبيانات التقنية التلقائية: عنوان IP المُخفى جزئياً، نوع المتصفح، نظام التشغيل، الصفحات التي زرتها، وقت الزيارة، ومدة البقاء. تُستخدم هذه البيانات لأغراض تحليلية وإحصائية لتحسين أداء الموقع.",
        },
        {
          heading: "2. كيف نستخدم بياناتك",
          body:
            "نستخدم بياناتك للأغراض التالية:\n• الرد على استفساراتك وطلبات التواصل.\n• معالجة طلبات التطوع والشراكات والتبرعات.\n• إرسال النشرة البريدية (للمشتركين فقط).\n• تحسين محتوى الموقع وتجربة المستخدم.\n• الالتزام بالمتطلبات القانونية والتنظيمية.\n\nلن نستخدم بياناتك لأغراض تسويقية تجارية ولن نبيعها لأطراف ثالثة.",
        },
        {
          heading: "3. التصوير والصور ومقاطع الفيديو",
          body:
            "بما أن منظمتنا تعمل في المجال الإنساني وتوثق أنشطتها الميدانية، فإن موقعنا يحتوي على صور وفيديوهات لـ:\n• توزيع المساعدات الغذائية والإغاثية.\n• الدورات التدريبية وورش العمل.\n• أنشطة التمكين الاقتصادي والمشاريع التنموية.\n• لقاءات التعايش السلمي والأنشطة المجتمعية.\n• المستفيدين من برامجنا بما في ذلك الأطفال والنساء والأسر.\n\nالتزاماتنا:\n• نحصل على موافقة شفهية أو كتابية من الأشخاص الظاهرين في الصور أو من أولياء أمورهم قبل النشر عندما يكون ذلك ممكناً عملياً.\n• في حالات الطوارئ الإنسانية حيث يتعذر الحصول على موافقة مسبقة، نلتزم بمعايير الكرامة الإنسانية ولا ننشر صوراً مهينة أو تعرض الأشخاص للضرر.\n• لا ننشر أسماء أو معلومات شخصية تحدد هوية الأطفال المرتبطة بصورهم.\n• لا نستخدم صور الأطفال لأغراض تجارية أو إعلانية.\n• نحترم طلبات إزالة الصور: إذا ظهرت في صورة على موقعنا وترغب في إزالتها، يرجى التواصل معنا وسنقوم بذلك في أقرب وقت.",
        },
        {
          heading: "4. خصوصية الأطفال",
          body:
            "نولي اهتماماً خاصاً لحماية خصوصية الأطفال في صورنا وفيديوهاتنا. نتبع الممارسات التالية:\n• لا ننشر معلومات شخصية تحدد هوية الطفل (الاسم الكامل، العنوان، رقم الهاتف).\n• نتجنب نشر صور قد تعرض الطفل للخطر أو الإحراج.\n• نراعي السياق الثقافي والاجتماعي عند نشر صور الأطفال.\n• نحصل على موافقة ولي الأمر عندما يكون ذلك ممكناً.\n• في حال وجود أي صورة تسبب قلقاً بشأن طفل، يرجى التواصل معنا فوراً.",
        },
        {
          heading: "5. مشاركة البيانات",
          body:
            "لا نبيع بياناتك الشخصية ولا نتاجر بها. قد نشاركها فقط في الحالات التالية:\n• مع الجهات الحكومية المختصة (المفوضية الإنسانية) عند الطلب القانوني.\n• مع المنظمات الشريكة لتنسيق الاستجابة الإنسانية (بموافقتك).\n• مع مزودي الخدمات التقنية (مثل خدمات البريد الإلكتروني) اللازمين لتشغيل الموقع، وذلك بحدود البيانات الضرورية فقط.\n• عند الضرورة القانونية لحماية حقوق المنظمة أو سلامة المستفيدين.",
        },
        {
          heading: "6. أمن البيانات",
          body:
            "نتخذ تدابير أمنية تقنية وتنظيمية لحماية بياناتك:\n• التحقق من المدخلات من جانب الخادم لمنع حقن الأكواد الخبيثة.\n• تحديد معدل الطلبات (Rate Limiting) لمنع الإساءة.\n• عدم تخزين بيانات الحسابات البنكية أو أرقام البطاقات على موقعنا (تتم عمليات الدفع عبر بوابات خارجية آمنة مثل PayPal و Stripe).\n• عدم عرض معلومات حساسة في رسائل الخطأ.\n• مراجعة دورية لأنظمة الحماية.",
        },
        {
          heading: "7. ملفات تعريف الارتباط والتخزين المحلي",
          body:
            "يستخدم موقعنا التخزين المحلي (localStorage) فقط لحفظ تفضيل اللغة (عربي/إنجليزي) لتحسين تجربتك. لا نستخدم ملفات تعريف ارتباط تتبعية لأغراض إعلانية. يدعم موقعنا أيضاً وضع العمل دون اتصال (Offline) عبر Service Worker الذي يخزن نسخة من الصفحات والموارد لزيارتها حتى عند انقطاع الإنترنت.",
        },
        {
          heading: "8. حقوقك",
          body:
            "لديك الحقوق التالية بشأن بياناتك الشخصية:\n• حق الوصول: طلب نسخة من البيانات التي نحتفظ بها عنك.\n• حق التصحيح: طلب تصحيح أي بيانات غير دقيقة.\n• حق الحذف: طلب حذف بياناتك (باستثناء ما يتطلبه القانون).\n• حق الاعتراض: الاعتراض على استخدام بياناتك لأغراض معينة.\n• حق سحب الموافقة: إلغاء الاشتراك في النشرة البريدية في أي وقت.\n\nلممارسة هذه الحقوق، تواصل معنا عبر البريد الإلكتروني: info@baladalkheir.org",
        },
        {
          heading: "9. الاحتفاظ بالبيانات",
          body:
            "نحتفظ ببياناتك طوال الفترة اللازمة للغرض الذي جُمعت من أجله:\n• رسائل التواصل: حتى يتم الرد عليها ومعالجتها.\n• بيانات التطوع والشراكة: طوال فترة العلاقة وما بعدها بفترة معقولة.\n• الاشتراك في النشرة: حتى إلغاء الاشتراك.\n• البيانات التقنية: لمدة لا تتجاوز 12 شهراً.\n• الصور والمواد الإعلامية: وفقاً لسياسة الأرشفة المؤسسية مع احترام طلبات الإزالة.",
        },
        {
          heading: "10. روابط خارجية",
          body:
            "قد يحتوي موقعنا على روابط لمواقع خارجية (وسائل التواصل الاجتماعي، بوابات الدفع، مصادر معلومات). نحن غير مسؤولين عن سياسات الخصوصية لتلك المواقع، وننصحك بمراجعتها.",
        },
        {
          heading: "11. التغييرات على السياسة",
          body:
            "قد نقوم بتحديث سياسة الخصوصية من وقت لآخر. سيتم نشر التغييرات على هذه الصفحة مع تحديث تاريخ آخر تعديل. ننصحك بمراجعتها دورياً.",
        },
        {
          heading: "12. التواصل معنا",
          body:
            "لأي استفسار بخصوص سياسة الخصوصية أو بياناتك الشخصية، تواصل معنا:\n• البريد الإلكتروني: info@baladalkheir.org\n• واتساب: +249 123 456 789\n• المقر: شمال دارفور - الفاشر، السودان",
        },
      ],
    },
    terms: {
      title: "الشروط والأحكام",
      lastUpdated: "آخر تحديث: يناير 2025",
      intro:
        "باستخدامك لموقع منظمة بلد الخير للسلام والتنمية، فإنك توافق على الشروط والأحكام التالية. يرجى قراءتها بعناية. إذا لم توافق على أي جزء منها، يرجى عدم استخدام الموقع.",
      sections: [
        {
          heading: "1. قبول الشروط",
          body:
            "بدخولك إلى موقعنا وتصفحك له، فإنك تقر بأنك قرأت هذه الشروط ووافقت عليها. إذا كنت تستخدم الموقع نيابة عن منظمة أو جهة، فإنك تقر بأنك مخول بذلك.",
        },
        {
          heading: "2. استخدام الموقع",
          body:
            "تلتزم باستخدام الموقع لأغراض مشروعة فقط. يُحظر:\n• استخدام الموقع لأي أنشطة غير قانونية أو ضارة.\n• محاولة الوصول غير المصرح به إلى أنظمة الموقع أو بياناته.\n• إرسال محتوى يحتوي على فيروسات أو أكواد خبيثة.\n• جمع بيانات المستخدمين الآخرين دون إذن.\n• انتحال شخصية المنظمة أو موظفيها.\n• استخدام أدوات آلية لاستخراج المحتوى (Scraping) دون إذن.",
        },
        {
          heading: "3. التبرعات",
          body:
            "عند تبرعك لمنظمة بلد الخير:\n• تؤكد أن المبلغ المتبرع به من مصدر مشروع.\n• يتم صرف التبرعات لمستحقيها وفق احتياجاتهم الميدانية وأولويات المنظمة.\n• تخضع جميع التبرعات للتدقيق والمتابعة الميدانية.\n• المعاملات البنكية تتم عبر بوابات خارجية آمنة (PayPal/Stripe) ولا نخزن بيانات بطاقاتك.\n• التبرعات غير قابلة للاسترداد بعد تحويلها للمستفيدين، إلا في حالات استثنائية يقررها مجلس الإدارة.\n• تصلك إيصالات التبرع عند الطلب.",
        },
        {
          heading: "4. الملكية الفكرية",
          body:
            "جميع المحتويات على هذا الموقع، بما في ذلك النصوص والصور والفيديوهات والشعار والتصميم والأكواد، هي ملك لمنظمة بلد الخير للسلام والتنمية ومحمية بقوانين الملكية الفكرية.\n• يُسمح بتصفح المحتوى واستخدامه لأغراض شخصية غير تجارية.\n• يُحظر إعادة نشر المحتوى أو نسخه أو تعديله دون إذن كتابي مسبق.\n• عند الإذن بالنشر، يجب ذكر المصدر والمنظمة بوضوح.\n• صور المستفيدين والأطفال تخضع لقيود إضافية (راجع سياسة الخصوصية).",
        },
        {
          heading: "5. محتوى المستخدم",
          body:
            "عند إرسالك رسالة عبر نموذج التواصل:\n• تؤكد أن المعلومات المقدمة دقيقة قدر الإمكان.\n• تمنحنا الحق في استخدام معلوماتك للرد على طلبك ومعالجته.\n• تتحمل مسؤولية محتوى رسالتك، ولا يحق لك إرسال محتوى مسيء أو مضلل.\n• نقوم بالتحقق من المدخلات من جانب الخادم لمنع المحتوى الضار.",
        },
        {
          heading: "6. إخلاء المسؤولية",
          body:
            "يُقدم محتوى الموقع كما هو دون ضمانات صريحة أو ضمنية. نبذل قصارى جهدنا لضمان دقة المعلومات، لكننا لا نضمن خلوها من الأخطاء. المنظمة غير مسؤولة عن:\n• الأضرار المباشرة أو غير المباشرة الناتجة عن استخدام الموقع.\n• توفر الموقع بشكل مستمر (قد يتوقف للصيانة أو لأسباب تقنية).\n• محتوى المواقع الخارجية المرتبطة.\n• قرارات المتبرعين بناءً على معلومات الموقع.",
        },
        {
          heading: "7. روابط خارجية",
          body:
            "قد يحتوي الموقع على روابط لمواقع خارجية (وسائل التواصل، بوابات الدفع). هذه الروابط مقدمة للراحة فقط، ولا تعني تأييدنا لمحتوى تلك المواقع. نحن غير مسؤولين عن سياساتها أو محتواها.",
        },
        {
          heading: "8. العمل دون اتصال (Offline)",
          body:
            "يدعم موقعنا تقنية العمل دون اتصال عبر Service Worker، مما يتيح تصفح المحتوى المخزن مسبقاً عند انقطاع الإنترنت. ملاحظة:\n• المحتوى المخزن قد لا يكون محدثاً بأحدث التغييرات.\n• النماذج والتفاعلات قد لا تعمل دون اتصال.\n• يتم تحديث المحتوى المخزن تلقائياً عند عودة الاتصال.",
        },
        {
          heading: "9. التغييرات على الشروط",
          body:
            "نحتفظ بالحق في تعديل هذه الشروط في أي وقت. تسري التغييرات فور نشرها على هذه الصفحة. استمرارك في استخدام الموقع بعد التغييرات يعني موافقتك عليها.",
        },
        {
          heading: "10. القانون الحاكم",
          body:
            "تخضع هذه الشروط لقوانين جمهورية السودان. يتم حل أي نزاعات وفقاً للقوانين السودانية وفي المحاكم المختصة.",
        },
        {
          heading: "11. التواصل",
          body:
            "لأي استفسار بخصوص الشروط والأحكام:\n• البريد الإلكتروني: info@baladalkheir.org\n• واتساب: +249 123 456 789\n• المقر: شمال دارفور - الفاشر، السودان",
        },
      ],
    },
  },

  en: {
    privacy: {
      title: "Privacy Policy",
      lastUpdated: "Last updated: January 2025",
      intro:
        "Balad Alkheir for Peace & Development respects the privacy of its website visitors and is committed to protecting personal data. This policy explains how we collect, use, and protect your data when you visit our site or contact us.",
      sections: [
        {
          heading: "1. Data We Collect",
          body:
            "We collect two types of data:\n\nData you provide voluntarily: when filling out the contact form (name, phone/WhatsApp number, email, social media links, subject, message) or subscribing to the newsletter (email).\n\nAutomatic technical data: partially masked IP address, browser type, operating system, pages visited, visit time, and duration. This data is used for analytical and statistical purposes to improve site performance.",
        },
        {
          heading: "2. How We Use Your Data",
          body:
            "We use your data for the following purposes:\n• Responding to your inquiries and contact requests.\n• Processing volunteer, partnership, and donation requests.\n• Sending the newsletter (to subscribers only).\n• Improving website content and user experience.\n• Complying with legal and regulatory requirements.\n\nWe will not use your data for commercial marketing purposes and will not sell it to third parties.",
        },
        {
          heading: "3. Photography, Images & Videos",
          body:
            "As our organization works in the humanitarian field and documents its field activities, our website contains photos and videos of:\n• Food and relief aid distribution.\n• Training courses and workshops.\n• Economic empowerment activities and development projects.\n• Peaceful coexistence meetings and community activities.\n• Beneficiaries of our programs including children, women, and families.\n\nOur commitments:\n• We obtain verbal or written consent from people appearing in photos or their guardians before publication, whenever practically possible.\n• In humanitarian emergency situations where prior consent is not feasible, we adhere to human dignity standards and do not publish images that are degrading or could cause harm.\n• We do not publish names or personal information identifying children associated with their images.\n• We do not use images of children for commercial or advertising purposes.\n• We respect image removal requests: if you appear in a photo on our site and wish to have it removed, please contact us and we will do so promptly.",
        },
        {
          heading: "4. Children's Privacy",
          body:
            "We pay special attention to protecting children's privacy in our images and videos. We follow these practices:\n• We do not publish personal information identifying a child (full name, address, phone number).\n• We avoid publishing images that may expose a child to risk or embarrassment.\n• We consider cultural and social context when publishing children's images.\n• We obtain guardian consent whenever possible.\n• If any image raises concern about a child, please contact us immediately.",
        },
        {
          heading: "5. Data Sharing",
          body:
            "We do not sell or trade your personal data. We may share it only in the following cases:\n• With relevant government authorities (Humanitarian Aid Commission) upon legal request.\n• With partner organizations for humanitarian response coordination (with your consent).\n• With technical service providers (such as email services) necessary for site operation, limited to essential data only.\n• When legally necessary to protect the organization's rights or beneficiaries' safety.",
        },
        {
          heading: "6. Data Security",
          body:
            "We take technical and organizational security measures to protect your data:\n• Server-side input validation to prevent malicious code injection.\n• Rate limiting to prevent abuse.\n• We do not store bank account details or card numbers on our site (payments are processed via secure external gateways like PayPal and Stripe).\n• We do not display sensitive information in error messages.\n• Periodic review of protection systems.",
        },
        {
          heading: "7. Cookies & Local Storage",
          body:
            "Our site uses local storage (localStorage) only to save your language preference (Arabic/English) to improve your experience. We do not use tracking cookies for advertising purposes. Our site also supports offline mode via a Service Worker that caches pages and resources so the site can be visited even when the internet is unavailable.",
        },
        {
          heading: "8. Your Rights",
          body:
            "You have the following rights regarding your personal data:\n• Right of access: request a copy of the data we hold about you.\n• Right to correction: request correction of any inaccurate data.\n• Right to deletion: request deletion of your data (except as required by law).\n• Right to object: object to the use of your data for certain purposes.\n• Right to withdraw consent: unsubscribe from the newsletter at any time.\n\nTo exercise these rights, contact us at: info@baladalkheir.org",
        },
        {
          heading: "9. Data Retention",
          body:
            "We retain your data for as long as necessary for the purpose it was collected:\n• Contact messages: until responded to and processed.\n• Volunteer and partnership data: throughout the relationship and a reasonable period after.\n• Newsletter subscription: until unsubscription.\n• Technical data: for no longer than 12 months.\n• Images and media materials: according to institutional archiving policy, respecting removal requests.",
        },
        {
          heading: "10. External Links",
          body:
            "Our site may contain links to external websites (social media, payment gateways, information sources). We are not responsible for the privacy policies of those sites and advise you to review them.",
        },
        {
          heading: "11. Changes to This Policy",
          body:
            "We may update this privacy policy from time to time. Changes will be posted on this page with an updated last-modified date. We advise you to review it periodically.",
        },
        {
          heading: "12. Contact Us",
          body:
            "For any inquiry regarding the privacy policy or your personal data, contact us:\n• Email: info@baladalkheir.org\n• WhatsApp: +249 123 456 789\n• Address: North Darfur - Al-Fashir, Sudan",
        },
      ],
    },
    terms: {
      title: "Terms & Conditions",
      lastUpdated: "Last updated: January 2025",
      intro:
        "By using the Balad Alkheir for Peace & Development website, you agree to the following terms and conditions. Please read them carefully. If you do not agree with any part, please do not use the site.",
      sections: [
        {
          heading: "1. Acceptance of Terms",
          body:
            "By accessing and browsing our site, you acknowledge that you have read and agreed to these terms. If you use the site on behalf of an organization or entity, you confirm you are authorized to do so.",
        },
        {
          heading: "2. Use of Website",
          body:
            "You agree to use the site for legitimate purposes only. The following are prohibited:\n• Using the site for any illegal or harmful activities.\n• Attempting unauthorized access to site systems or data.\n• Sending content containing viruses or malicious code.\n• Collecting other users' data without permission.\n• Impersonating the organization or its staff.\n• Using automated tools to scrape content without permission.",
        },
        {
          heading: "3. Donations",
          body:
            "When donating to Balad Alkheir:\n• You confirm the donated amount is from a legitimate source.\n• Donations are disbursed to beneficiaries according to their field needs and organizational priorities.\n• All donations are subject to auditing and field follow-up.\n• Bank transactions are processed via secure external gateways (PayPal/Stripe) and we do not store your card details.\n• Donations are non-refundable after transfer to beneficiaries, except in exceptional cases decided by the Board.\n• Donation receipts are provided upon request.",
        },
        {
          heading: "4. Intellectual Property",
          body:
            "All content on this site—including texts, images, videos, logo, design, and code—is owned by Balad Alkheir for Peace & Development and protected by intellectual property laws.\n• Browsing and personal non-commercial use of content is permitted.\n• Republishing, copying, or modifying content without prior written permission is prohibited.\n• When publication is permitted, the source and organization must be clearly credited.\n• Images of beneficiaries and children are subject to additional restrictions (see Privacy Policy).",
        },
        {
          heading: "5. User Content",
          body:
            "When sending a message via the contact form:\n• You confirm the information provided is accurate to the best of your knowledge.\n• You grant us the right to use your information to respond to and process your request.\n• You are responsible for the content of your message and may not send abusive or misleading content.\n• We validate inputs server-side to prevent harmful content.",
        },
        {
          heading: "6. Disclaimer",
          body:
            "Site content is provided as-is without express or implied warranties. We make every effort to ensure information accuracy, but do not guarantee it is error-free. The organization is not responsible for:\n• Direct or indirect damages resulting from site use.\n• Continuous site availability (may stop for maintenance or technical reasons).\n• Content of linked external websites.\n• Donors' decisions based on site information.",
        },
        {
          heading: "7. External Links",
          body:
            "The site may contain links to external websites (social media, payment gateways). These links are provided for convenience only and do not imply endorsement of those sites' content. We are not responsible for their policies or content.",
        },
        {
          heading: "8. Offline Mode",
          body:
            "Our site supports offline mode via Service Worker technology, allowing browsing of previously cached content when internet is unavailable. Note:\n• Cached content may not reflect the latest changes.\n• Forms and interactions may not work offline.\n• Cached content is automatically updated when connection returns.",
        },
        {
          heading: "9. Changes to Terms",
          body:
            "We reserve the right to modify these terms at any time. Changes take effect immediately upon posting on this page. Your continued use of the site after changes indicates your agreement.",
        },
        {
          heading: "10. Governing Law",
          body:
            "These terms are governed by the laws of the Republic of Sudan. Any disputes are resolved in accordance with Sudanese law in competent courts.",
        },
        {
          heading: "11. Contact",
          body:
            "For any inquiry regarding terms and conditions:\n• Email: info@baladalkheir.org\n• WhatsApp: +249 123 456 789\n• Address: North Darfur - Al-Fashir, Sudan",
        },
      ],
    },
  },
} as const;
