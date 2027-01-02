'use strict';
// Everything on screen comes from events.json. Scraped text only ever goes in as text nodes.

const $ = (s, root = document) => root.querySelector(s);

/* ---------- two languages ----------
   index.html sets the language before the first paint, from the address or this browser. The English phrase is the key: T`Copied`, or
   T`Pitch by ${day}`, which looks up 'Pitch by {}'. A phrase missing here shows in English, and a test lists it.
   Titles, organizers, venues, prices and descriptions stay as published. */
const LANG = document.documentElement.lang === 'ar' ? 'ar' : 'en', RTL = LANG === 'ar', SIDE = RTL ? -1 : 1, COMMA = RTL ? '، ' : ', ';
const OTHER = RTL ? ['en', 'English'] : ['ar', 'العربية'];
const AR = {
  // Words the run or the server writes, looked up as they arrive.
  'Flagship': 'فعالية كبرى',
  'Career fair': 'ملتقى توظيف',
  'University conference': 'مؤتمر جامعي',
  'Hackathon or youth summit': 'هاكاثون أو قمة شبابية',
  'Student activity': 'نشاط طلابي',
  'Education or career summit': 'قمة تعليمية أو مهنية',
  'Language and culture': 'لغات وثقافة',
  'Music and festival': 'موسيقى ومهرجانات',
  'General': 'عام',
  'Student-run medical': 'طبي بتنظيم طلابي',
  'Medical or B2B': 'طبي أو بين الشركات',
  'Tour, kids or private': 'رحلات أو أطفال أو خاص',
  'Contact the organizer early about a booth or partnership.': 'تواصلوا مع المنظم مبكرًا بشأن ركن أو شراكة.',
  'Ask for an exhibitor or community-partner booth.': 'اطلبوا ركنًا كعارض أو كشريك مجتمعي.',
  'Offer a speaker, a booth or a media partnership.': 'اعرضوا متحدثًا أو ركنًا أو شراكة إعلامية.',
  'Offer a partnership and collect leads on the day.': 'اعرضوا شراكة، واجمعوا بيانات المهتمين في يوم الفعالية.',
  'Contact the student team about a joint activity.': 'تواصلوا مع الفريق الطلابي بشأن نشاط مشترك.',
  'Ask about a booth or a career-talk slot.': 'اسألوا عن ركن أو فقرة للحديث عن المسار المهني.',
  'Attend, and propose a co-hosted session.': 'احضروا، واقترحوا جلسة مشتركة.',
  'Consider only if a booth or ticket giveaway is offered.': 'تستحق النظر فقط إذا عُرض ركن أو تذاكر مجانية.',
  'Attend only if the topic fits a current campaign.': 'احضروا فقط إذا كان الموضوع يناسب حملة حالية.',
  'Contact the student organizers about a booth.': 'تواصلوا مع الطلاب المنظمين بشأن ركن.',
  'Skip. The audience is professional, not students.': 'لا تناسبنا: الجمهور من المهنيين لا الطلاب.',
  'Skip. Not a B2C student audience.': 'لا تناسبنا: الجمهور ليس من الطلاب.',
  'High': 'عالية',
  'Medium': 'متوسطة',
  'Low': 'منخفضة',
  'Cairo': 'القاهرة',
  'Giza': 'الجيزة',
  'Alexandria': 'الإسكندرية',
  'North Coast': 'الساحل الشمالي',
  'Dakahlia': 'الدقهلية',
  'Gharbia': 'الغربية',
  'Sharqia': 'الشرقية',
  'Kafr El Sheikh': 'كفر الشيخ',
  'Qalyubia': 'القليوبية',
  'Menoufia': 'المنوفية',
  'Beheira': 'البحيرة',
  'Damietta': 'دمياط',
  'Port Said': 'بورسعيد',
  'Ismailia': 'الإسماعيلية',
  'Suez': 'السويس',
  'Fayoum': 'الفيوم',
  'Beni Suef': 'بني سويف',
  'Minya': 'المنيا',
  'Assiut': 'أسيوط',
  'Sohag': 'سوهاج',
  'Qena': 'قنا',
  'Luxor': 'الأقصر',
  'Aswan': 'أسوان',
  'Red Sea': 'البحر الأحمر',
  'New Valley': 'الوادي الجديد',
  'South Sinai': 'جنوب سيناء',
  'North Sinai': 'شمال سيناء',
  'Matrouh': 'مطروح',
  'City not stated': 'المدينة غير مذكورة',
  'Alexandria and coast': 'الإسكندرية والساحل',
  'Delta and Canal': 'الدلتا والقناة',
  'Upper Egypt, Sinai, Red Sea': 'الصعيد وسيناء والبحر الأحمر',
  'all Egypt': 'كل مصر',
  'OK': 'قُرئ',
  'Empty': 'فارغ',
  'Failed': 'فشل',
  'Blocked': 'محجوب',
  'Dropped': 'انخفض',
  'Announcement': 'إعلان',
  'Added by team': 'أضافه الفريق',
  'Official: {}': 'الموقع الرسمي: {}',
  'did not answer': 'لم يرد',
  'could not connect': 'تعذّر الاتصال به',
  'answered with a waiting page': 'رد بصفحة انتظار',
  'Refuses automated reading.': 'يرفض القراءة الآلية.',
  'Page checked': 'فُحصت الصفحة',
  'Instagram API': 'واجهة Instagram البرمجية',
  'Announcement post': 'منشور الإعلان',
  'Free': 'مجاني',
  'students named as audience': 'الطلاب مذكورون ضمن الجمهور',
  'university organizer': 'منظم جامعي',
  'free entry': 'دخول مجاني',
  'online only': 'عبر الإنترنت فقط',
  'date': 'الموعد',
  'time': 'الوقت',
  'venue': 'المكان',
  'title': 'العنوان',
  'start': 'موعد البداية',
  'address': 'العنوان الجغرافي',
  'organizer': 'المنظم',
  'description': 'الوصف',
  'Organizer page': 'صفحة المنظم',
  'TED profile of the organizer': 'ملف المنظم على TED',
  'WhatsApp': 'واتساب',
  'Facebook': 'فيسبوك',
  'Instagram': 'إنستجرام',
  'Waiting for a machine': 'في انتظار جهاز',
  'Get the code': 'جلب الكود',
  'Set up Python': 'تجهيز Python',
  'Install libraries': 'تثبيت المكتبات',
  'Get the pages saved by the last run': 'جلب صفحات القراءة السابقة',
  'Read sources': 'قراءة المصادر',
  'Read Instagram': 'قراءة إنستجرام',
  'Check the event': 'فحص الفعالية',
  'Publish': 'النشر',
  'Team tools are not set up yet.': 'أدوات الفريق غير مفعّلة بعد.',
  'GitHub refused the key. It may have expired.': 'رفض GitHub المفتاح. ربما انتهت صلاحيته.',
  'GitHub did not answer properly. Try again in a minute.': 'لم يرد GitHub كما يجب. حاولوا بعد دقيقة.',
  'GitHub could not be reached. Try again in a minute.': 'تعذّر الوصول إلى GitHub. حاولوا بعد دقيقة.',
  'The event is missing.': 'بيانات الفعالية ناقصة.',
  'The event needs a title, a date and an https link.': 'تحتاج الفعالية إلى عنوان وموعد ورابط https.',
  'The request is not readable.': 'تعذّرت قراءة الطلب.',
  'Wrong passcode.': 'رمز المرور غير صحيح.',
  // Pieces of sentences.
  'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec': 'يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر',
  'Sat Sun Mon Tue Wed Thu Fri': 'السبت الأحد الاثنين الثلاثاء الأربعاء الخميس الجمعة',
  'ended': 'انتهت',
  'on now': 'جارية الآن',
  'today': 'اليوم',
  'tomorrow': 'غدًا',
  'overdue': 'فات موعدها',
  'last day': 'آخر يوم',
  'at the next run': 'مع القراءة التالية',
  'events': 'فعالية',
  'high': 'عالية',
  ' priority': ' الأولوية',
  'flagships': 'فعاليات كبرى',
  'this week': 'هذا الأسبوع',
  'all sources read': 'قُرئت كل المصادر',
  'data saver is on': 'وضع توفير البيانات مفعّل',
  'this device needs its power for the list': 'هذا الجهاز يحتاج إلى قدرته لعرض القائمة',
  'run at a university': 'تُقام في جامعة',
  'students invited': 'الطلاب مدعوون',
  'online only, no booth': 'عبر الإنترنت، بلا ركن',
  'neither event is High': 'لا فعالية منهما عالية الأولوية',
  'one event is High': 'إحداهما عالية الأولوية',
  'both events are High': 'كلتاهما عالية الأولوية',
  'the organizer gave none': 'لم يعلنه المنظم',
  'on its own page': 'في صفحتها الرسمية',
  'search links below': 'روابط البحث بالأسفل',
  'time not stated': 'الوقت غير مذكور',
  'from ': 'من ',
  'found on ': 'من ',
  ', now ': '، والآن ',
  'add your name and email': 'أضف اسمك وبريدك',
  'Previous day': 'اليوم السابق',
  'Previous week': 'الأسبوع السابق',
  'Previous month': 'الشهر السابق',
  'Next day': 'اليوم التالي',
  'Next week': 'الأسبوع التالي',
  'Next month': 'الشهر التالي',
  ', on Horizon': '، في قائمة «لاحقًا»',
  ', never read': '، لم يُقرأ من قبل',
  ', so check this source': '، فيجب مراجعة هذا المصدر',
  ' (you have a draft)': ' (لديك مسودة)',
  ', open the day': '، فتح اليوم',
  ', end not stated': '، وقت الانتهاء غير مذكور',
  ' organizers have an email, WhatsApp, Facebook or Instagram published on their own or the event page. For the rest, use the searches.': ' منظمًا نُشر لهم بريد أو واتساب أو فيسبوك أو إنستجرام في صفحتهم أو صفحة الفعالية. للباقين استخدموا روابط البحث.',
  '1 to 6': '1 – 6',
  // Whole phrases.
  'Cards': 'البطاقات',
  'Map': 'الخريطة',
  'Table': 'الجدول',
  'Conflicts': 'التعارضات',
  'Calendar': 'التقويم',
  'Leads': 'المنظمون',
  'Night': 'ليلي',
  'OLED black': 'أسود OLED',
  'Daylight': 'نهاري',
  'Highest score': 'الأعلى درجة',
  'Pitch deadline': 'آخر موعد للمراسلة',
  'Soonest first': 'الأقرب موعدًا',
  'Title A to Z': 'العنوان أبجديًا',
  'City A to Z': 'المدينة أبجديًا',
  'Pitch this week': 'راسلوهم هذا الأسبوع',
  'Ready to pitch': 'جاهزة للمراسلة',
  'Shortlist, this browser only': 'المفضلة، في هذا المتصفح فقط',
  'Has a draft': 'لها مسودة',
  'New this week': 'جديدة هذا الأسبوع',
  'Changed this week': 'تغيّرت هذا الأسبوع',
  'Copied': 'تم النسخ',
  'Copy was blocked. Select the text and copy it.': 'مُنع النسخ. حدّدوا النص وانسخوه.',
  'The list did not load': 'لم تُحمّل القائمة',
  'This device is offline, and no earlier list is saved here.': 'الجهاز غير متصل، ولا توجد قائمة سابقة محفوظة هنا.',
  'Try again': 'إعادة المحاولة',
  'Minor': 'بسيط',
  'Serious': 'مؤثر',
  'Major': 'كبير',
  'This week': 'هذا الأسبوع',
  'Scores 6.0 or more, in person, with an email, WhatsApp, Facebook or Instagram': 'درجتها 6.0 أو أكثر، وحضورية، ولها بريد أو واتساب أو فيسبوك أو إنستجرام',
  'Ready to pitch this week': 'جاهزة للمراسلة هذا الأسبوع',
  'Next to pitch': 'التالية في المراسلة',
  'Score ': 'الدرجة ',
  'Best score ': 'أعلى درجة ',
  'Write a pitch': 'كتابة رسالة',
  'More': 'المزيد',
  'Show every event here': 'عرض كل الفعاليات هنا',
  'Score 8.5 or more': 'درجتها 8.5 أو أكثر',
  'Named on the flagship watchlist': 'ضمن قائمة الفعاليات الكبرى',
  'On in the next seven days': 'تُقام خلال سبعة أيام',
  'Updated ': 'آخر تحديث ',
  'Cairo time. ': 'بتوقيت القاهرة. ',
  'Opens the source list.': 'يفتح قائمة المصادر.',
  'All Egypt': 'كل مصر',
  'Cities': 'المدن',
  'Areas': 'المناطق',
  'Any date': 'أي موعد',
  'Any priority': 'أي أولوية',
  'Flagships': 'الفعاليات الكبرى',
  'Any status': 'أي حالة',
  'All types': 'كل الأنواع',
  'All sources': 'كل المصادر',
  'Hidden in this browser': 'أُخفيت في هذا المتصفح',
  'Needs a date': 'تحتاج إلى موعد',
  'Posts that look like events but state no date RADAR could read. Not counted above.': 'منشورات تبدو فعاليات، لكن لم يجد RADAR فيها موعدًا واضحًا. غير محسوبة في الأعداد أعلاه.',
  'Open post': 'فتح المنشور',
  'Open the post, then fill in the date and place it states.': 'افتحوا المنشور، ثم أدخلوا الموعد والمكان المذكورين فيه.',
  'Add date': 'إضافة موعد',
  'Not an event': 'ليس فعالية',
  'The queue is clear in this browser.': 'لا منشورات تنتظر في هذا المتصفح.',
  'Show fewer': 'عرض أقل',
  'No post is waiting for a date.': 'لا منشور ينتظر موعدًا.',
  'Horizon': 'لاحقًا',
  'Later than six months, or without an exact date yet. Not counted above.': 'بعد أكثر من ستة أشهر، أو بلا موعد محدد بعد. غير محسوبة في الأعداد أعلاه.',
  'No date yet': 'لا موعد بعد',
  'Source details': 'تفاصيل المصادر',
  'Keyboard shortcuts': 'اختصارات لوحة المفاتيح',
  'The map drawing did not load. The ranked list is complete.': 'لم يُحمّل رسم الخريطة. القائمة المرتبة كاملة.',
  'Many': 'كثير من',
  'Draft': 'مسودة',
  'New': 'جديدة',
  'No contact': 'بلا وسيلة تواصل',
  'Open the official page': 'فتح الصفحة الرسمية',
  'Add to Google Calendar': 'إضافة إلى تقويم Google',
  'Save in this browser': 'حفظ في هذا المتصفح',
  'Link copied': 'نُسخ الرابط',
  'Copy was blocked. Open the event to copy its address.': 'مُنع النسخ. افتحوا الفعالية وانسخوا عنوانها.',
  'Continue the pitch': 'متابعة الرسالة',
  'Shared shortlist': 'مفضلة مشتركة',
  'Copy shortlist link': 'نسخ رابط المفضلة',
  'They ended, or were canceled or removed': 'انتهت أو أُلغيت أو حُذفت',
  'Add these to my shortlist': 'إضافتها إلى مفضلتي',
  'Nothing matches ': 'لا نتائج مع: ',
  'Open an event and choose Shortlist to keep it here.': 'افتحوا فعالية واختاروا «المفضلة» لتبقى هنا.',
  'Remove a filter above, or start over.': 'أزيلوا أحد عوامل التصفية أعلاه، أو ابدأوا من جديد.',
  'Under 14 days away, or online': 'باقٍ عليها أقل من 14 يومًا، أو عبر الإنترنت',
  'High priority': 'أولوية عالية',
  'Medium priority': 'أولوية متوسطة',
  'Low priority': 'أولوية منخفضة',
  'A to Z': 'أبجديًا',
  'Show': 'عرض',
  'TEDx season': 'موسم TEDx',
  'Clear all': 'مسح الكل',
  'Priority': 'الأولوية',
  'Map area': 'نطاق الخريطة',
  'Cairo and Delta': 'القاهرة والدلتا',
  'Ranked events': 'الفعاليات مرتبة',
  'Ranked': 'الترتيب',
  'Score': 'الدرجة',
  'Event': 'الفعالية',
  'Date': 'الموعد',
  'Pitch by': 'المراسلة حتى',
  'City': 'المدينة',
  'Type': 'النوع',
  'Source': 'المصدر',
  'Actions': 'الإجراءات',
  'Under 6.0, online, or less than 14 days away': 'أقل من 6.0، أو عبر الإنترنت، أو باقٍ عليها أقل من 14 يومًا',
  'Not stated': 'غير مذكور',
  'Only weeks with a clash': 'الأسابيع التي فيها تعارض فقط',
  'Not checked, because no city is stated: ': 'لم تُفحص لأن مدينتها غير مذكورة: ',
  'No clash in this selection.': 'لا تعارض في هذا الاختيار.',
  'No clash': 'لا تعارض',
  'Today': 'اليوم',
  'Day': 'يوم',
  'Week': 'أسبوع',
  'Month': 'شهر',
  'Clash': 'تعارض',
  'Nothing here scores 6.0 or more. Switch on “Under 6.0” to see the rest.': 'لا فعالية هنا درجتها 6.0 أو أكثر. فعّلوا «أقل من 6.0» لرؤية الباقي.',
  'Nothing listed in this selection.': 'لا فعاليات في هذا الاختيار.',
  'Calendar span': 'مدى التقويم',
  'Time not stated': 'الوقت غير مذكور',
  'Free day': 'يوم بلا فعاليات',
  'All day, or no time stated': 'طوال اليوم، أو بلا وقت مذكور',
  'No time stated': 'بلا وقت مذكور',
  'High priority without a contact': 'أولوية عالية بلا وسيلة تواصل',
  'High priority, no contact yet': 'أولوية عالية، بلا وسيلة تواصل بعد',
  'Find these first. The nearest pitch deadline is on top.': 'ابدأوا بهذه. الأقرب في موعد المراسلة أولًا.',
  'Export leads CSV': 'تصدير المنظمين CSV',
  'Organizer not stated': 'المنظم غير مذكور',
  'No contact stated': 'لا وسيلة تواصل مذكورة',
  'Search': 'بحث',
  'Pitch': 'مراسلة',
  'Close': 'إغلاق',
  'Close (Esc)': 'إغلاق (Esc)',
  'Ended': 'انتهت',
  'Online only': 'عبر الإنترنت فقط',
  'Overdue': 'فات الموعد',
  'Email': 'البريد',
  'Contact': 'التواصل',
  'None stated': 'غير مذكور',
  'Proof': 'الإثبات',
  'Previous event': 'الفعالية السابقة',
  'Next event': 'الفعالية التالية',
  'Copy link': 'نسخ الرابط',
  'Date not announced': 'الموعد لم يُعلن',
  'Open your draft': 'فتح مسودتك',
  'Official page': 'الصفحة الرسمية',
  'Saved in this browser only': 'محفوظة في هذا المتصفح فقط',
  'Shortlist': 'المفضلة',
  'Contacts': 'وسائل التواصل',
  'No contact stated on the event page.': 'لا وسيلة تواصل مذكورة في صفحة الفعالية.',
  'Checked': 'الفحص',
  'Found on': 'وُجدت في',
  'Seen': 'شوهدت',
  'Expires': 'تنتهي',
  'Price and audience': 'السعر والجمهور',
  'Price': 'السعر',
  'Attendance': 'الحضور',
  'Organizer': 'المنظم',
  'Date as published': 'الموعد كما نُشر',
  'More dates': 'مواعيد أخرى',
  'Save the date': 'حفظ الموعد',
  'Register': 'التسجيل',
  'Google Calendar': 'تقويم Google',
  'Apple Calendar': 'تقويم Apple',
  'Changed': 'ما تغيّر',
  'Description': 'الوصف',
  'On your shortlist, in this browser': 'أُضيفت إلى مفضلتك في هذا المتصفح',
  'This browser does not allow saving': 'هذا المتصفح لا يسمح بالحفظ',
  'Removed from your shortlist': 'أُزيلت من مفضلتك',
  'Pitch text': 'نص الرسالة',
  'Write it again from the fields': 'إعادة كتابتها من الحقول',
  'Delete draft': 'حذف المسودة',
  'Delete this draft? This cannot be undone.': 'حذف هذه المسودة؟ لا يمكن التراجع عن ذلك.',
  'Draft deleted': 'حُذفت المسودة',
  'From': 'من',
  'Your name': 'اسمك',
  'Phone (optional)': 'الهاتف (اختياري)',
  'Sent it? ': 'أُرسلت؟ ',
  'Event, organizer, link, Sent, your name, today and the day to follow up': 'الفعالية والمنظم والرابط وحالة الإرسال واسمك وتاريخ اليوم ويوم المتابعة',
  'Row copied. In the Outreach tab, choose the first empty Event cell and press Ctrl+Shift+V.': 'نُسخ الصف. في تبويب Outreach اختاروا أول خلية فارغة في عمود Event، ثم اضغطوا Ctrl+Shift+V.',
  'Copy its row for the Outreach sheet': 'نسخ صفها لجدول Outreach',
  'To': 'إلى',
  'No contact stated. Use the search links in the event.': 'لا وسيلة تواصل مذكورة. استخدموا روابط البحث في الفعالية.',
  'Language': 'اللغة',
  'Tone': 'الأسلوب',
  'Friendly': 'ودي',
  'Formal': 'رسمي',
  'Short': 'مختصر',
  'Purpose': 'الغرض',
  'Booth': 'ركن',
  'PR collab': 'تعاون إعلامي',
  'Follow-up': 'متابعة',
  'Copy pitch': 'نسخ الرسالة',
  'Opens your mail app with the pitch filled in': 'يفتح تطبيق البريد وفيه الرسالة',
  'Opens WhatsApp with the pitch filled in': 'يفتح واتساب وفيه الرسالة',
  'Copies the pitch and opens Google Calendar with the contacts filled in': 'ينسخ الرسالة ويفتح تقويم Google وفيه وسائل التواصل',
  'Nothing is sent from here. Your details and drafts stay in this browser.': 'لا يُرسل شيء من هنا. بياناتك ومسوداتك تبقى في هذا المتصفح.',
  'Open the pitch': 'فتح الرسالة',
  'Minimize the pitch': 'تصغير الرسالة',
  'Close, your changes are kept': 'إغلاق مع الاحتفاظ بالتعديلات',
  'Close, your changes are kept (Esc)': 'إغلاق مع الاحتفاظ بالتعديلات (Esc)',
  'Sources and display': 'المصادر والعرض',
  'Sources': 'المصادر',
  'Theme': 'المظهر',
  'Compact rows': 'صفوف متقاربة',
  '3D map': 'خريطة ثلاثية الأبعاد',
  'Calendar (ICS)': 'تقويم (ICS)',
  'Leads CSV': 'المنظمون CSV',
  'Team tools': 'أدوات الفريق',
  'Add an event': 'إضافة فعالية',
  'Posts that need a date': 'منشورات تحتاج إلى موعد',
  'The server did not answer. Check your connection and try again.': 'لم يرد الخادم. تحققوا من الاتصال ثم حاولوا مرة أخرى.',
  'Something went wrong.': 'حدث خطأ ما.',
  'The run was canceled.': 'أُلغيت القراءة.',
  'Updating the site': 'تحديث الموقع',
  'Starting': 'جارٍ البدء',
  'The run finished, but the site has not updated yet. Reload in a few minutes.': 'انتهت القراءة، لكن الموقع لم يتحدث بعد. أعيدوا التحميل بعد دقائق.',
  'A run is already in progress.': 'هناك قراءة جارية بالفعل.',
  'A run is already in progress. Following it.': 'هناك قراءة جارية بالفعل، وهذه متابعتها.',
  'Started. The button shows each step until the new list is live.': 'بدأت القراءة. يعرض الزر كل خطوة حتى تظهر القائمة الجديدة.',
  'Scrape': 'تحديث',
  'Facebook events: student events in Egypt': 'فعاليات فيسبوك: فعاليات طلابية في مصر',
  'Facebook events: ملتقى توظيف': 'فعاليات فيسبوك: ملتقى توظيف',
  'Facebook events: hackathon in Cairo': 'فعاليات فيسبوك: هاكاثون في القاهرة',
  'Instagram posts, last month: university events': 'منشورات إنستجرام، آخر شهر: فعاليات جامعية',
  'Instagram posts, last month: in Arabic': 'منشورات إنستجرام، آخر شهر: بالعربية',
  'Facebook posts, last month: call for partners': 'منشورات فيسبوك، آخر شهر: دعوات للشركاء',
  'Checking': 'جارٍ التحقق',
  'Viewing is open to everyone. Scrape now and adding events need the team passcode.': 'المشاهدة متاحة للجميع. تحديث المصادر وإضافة الفعاليات يحتاجان إلى رمز مرور الفريق.',
  'Team passcode': 'رمز مرور الفريق',
  'Unlock': 'فتح',
  'Clip from any page': 'الالتقاط من أي صفحة',
  'Drag this to your bookmarks bar. Click it on a Facebook event, an Instagram post or any event page, and the form above opens with what that page states. Select text first to use it as the description.': 'اسحبوا هذا الزر إلى شريط الإشارات المرجعية. عند الضغط عليه في فعالية على فيسبوك أو منشور على إنستجرام أو أي صفحة فعالية، يُفتح النموذج أعلاه وفيه ما تذكره الصفحة. لاستخدام نص كوصف، حدّدوه أولًا.',
  'Drag it to the bookmarks bar instead of clicking it.': 'اسحبوه إلى شريط الإشارات المرجعية بدلًا من الضغط عليه.',
  'Clip to RADAR': 'التقاط إلى RADAR',
  'On Android, install this site from the Chrome menu. RADAR then appears in the Share list of other apps.': 'على Android، ثبّتوا الموقع من قائمة Chrome، فيظهر RADAR في قائمة المشاركة داخل التطبيقات الأخرى.',
  'Look on social media': 'البحث في وسائل التواصل',
  'These searches open in a new tab, with your own account where one is needed. Clip what you find.': 'تُفتح هذه الروابط في تبويب جديد، وبحسابك حيث يلزم. التقطوا ما تجدونه.',
  'This device': 'هذا الجهاز',
  'The passcode is saved in this browser.': 'رمز المرور محفوظ في هذا المتصفح.',
  'Forget passcode': 'نسيان رمز المرور',
  'Add event': 'إضافة الفعالية',
  'This event is already over.': 'انتهت هذه الفعالية بالفعل.',
  'Sending': 'جارٍ الإرسال',
  'Not added: the event did not pass the checks. ': 'لم تُضف: لم تجتز الفعالية الفحص. ',
  'See why on GitHub': 'السبب على GitHub',
  'Title, exactly as announced': 'العنوان كما أُعلن تمامًا',
  'Link to the event page or post': 'رابط صفحة الفعالية أو المنشور',
  'A full address that starts with https://': 'عنوان كامل أوله https://',
  'Starts on': 'تبدأ في',
  'At (Cairo time)': 'الساعة (بتوقيت القاهرة)',
  'Ends on (optional)': 'تنتهي في (اختياري)',
  'At (optional)': 'الساعة (اختياري)',
  'Venue': 'المكان',
  'City or address': 'المدينة أو العنوان',
  'I checked: this event is in Egypt': 'تحققت: هذه الفعالية في مصر',
  'Online only, with an Egyptian organizer': 'عبر الإنترنت فقط، والمنظم مصري',
  'Registration link': 'رابط التسجيل',
  'The list is public. Leave out private phone numbers and personal emails.': 'القائمة عامة. لا تكتبوا أرقام هواتف خاصة أو بريدًا شخصيًا.',
  'That clip could not be read. Open the event and click the bookmark again.': 'تعذّرت قراءة ما التُقط. افتحوا الفعالية واضغطوا الإشارة المرجعية مرة أخرى.',
  'The page': 'الصفحة',
  'another app': 'تطبيق آخر',
  'Open event': 'فتح الفعالية',
  'Remove from shortlist': 'إزالة من المفضلة',
  'Add to shortlist': 'إضافة إلى المفضلة',
  'Recent searches': 'عمليات البحث الأخيرة',
  'Views': 'طرق العرض',
  'Clear filters': 'مسح التصفية',
  'Scrape now': 'تحديث المصادر الآن',
  'Sources and downloads': 'المصادر والتنزيلات',
  'Download the events shown, CSV': 'تنزيل الفعاليات المعروضة، CSV',
  'Download the events shown, ICS': 'تنزيل الفعاليات المعروضة، ICS',
  'Compact or roomy rows': 'صفوف متقاربة أو متباعدة',
  'Commands': 'الأوامر',
  'Events': 'الفعاليات',
  'Events to pitch this week': 'فعاليات تُراسل هذا الأسبوع',
  'Nothing by that name. Try a venue or a city.': 'لا شيء بهذا الاسم. جرّبوا مكانًا أو مدينة.',
  'No date': 'بلا موعد',
  'Run': 'تنفيذ',
  'Action': 'إجراء',
  'Event, view or command': 'فعالية أو طريقة عرض أو أمر',
  'Change theme': 'تغيير المظهر',
  'Open the event': 'فتح الفعالية',
  'Go to filters': 'الذهاب إلى التصفية',
  'Switch view': 'تغيير طريقة العرض',
  'Next theme': 'المظهر التالي',
  'Day, week or month, in Calendar': 'يوم أو أسبوع أو شهر، في التقويم',
  'Jump to an event or command': 'الانتقال إلى فعالية أو أمر',
  'More actions, in Ctrl K': 'إجراءات أخرى، داخل Ctrl K',
  'This list': 'هذه القائمة',
  'No connection. The last list stays here.': 'لا اتصال. تبقى آخر قائمة هنا.',
  'Back online': 'عاد الاتصال',
  'Draft kept in this browser': 'المسودة محفوظة في هذا المتصفح',
  // Phrases in index.html.
  'Skip to events': 'الانتقال إلى الفعاليات',
  'Search events in Arabic or English': 'البحث في الفعاليات بالعربية أو الإنجليزية',
  'Place': 'المكان',
  'Filters': 'التصفية',
  'When': 'الموعد',
  'Status': 'الحالة',
  'Sort': 'الترتيب',
  'Show events': 'عرض الفعاليات',
  'Jump to an event, view or command': 'الانتقال إلى فعالية أو طريقة عرض أو أمر',
  'Read all sources again. Needs the team passcode.': 'قراءة كل المصادر من جديد. يحتاج إلى رمز مرور الفريق.',
  'Counts. Choose one to filter.': 'أعداد. اختيار أحدها يصفّي القائمة.',
  'Clear': 'مسح',
  'Compact rows (D)': 'صفوف متقاربة (D)',
  'Loading events…': 'جارٍ تحميل الفعاليات…',
  'Source health': 'حالة المصادر',
  'Type an event, view or command': 'اكتبوا اسم فعالية أو طريقة عرض أو أمر',
  'Results': 'النتائج',
  'Open': 'فتح',
  'Move': 'تنقّل',
  // Phrases with values in them, filled in order, or by number where Arabic turns them round.
  '{} to {} {}': '{} إلى {} {}',
  '{} to {}': '{} إلى {}',
  '{}: {}': '{}: {}',
  '{} ({})': '{} ({})',
  '{} {}': '{1}: {0}',
  '{} {}. ': '{}: {}. ',
  'in {}': 'بعد {}',
  '{} clash': 'تعارض {}',
  'A newer list is here: {}, {} before': 'وصلت قائمة أحدث: {}، وكانت {}',
  'events.json answered with: {}.': 'رد الملف events.json بالآتي: {}.',
  'On your shortlist, changed: {}': 'تغيّرت في مفضلتك: {}',
  '{} events on your shortlist changed.': 'عدد ما تغيّر في مفضلتك: {}.',
  'Clashes with {}': 'تتعارض مع {}',
  ' and {} more': ' و{} غيرها',
  '{} left': 'باقٍ {}',
  'Pitch by {}': 'المراسلة حتى {}',
  'pitch by {}': 'المراسلة حتى {}',
  ' · pitch by {}': ' · المراسلة حتى {}',
  'Write a pitch for {}': 'كتابة رسالة بشأن {}',
  'Nothing in {} scores 6.0 or more with a contact and two weeks to go.': 'في {}: لا فعالية درجتها 6.0 أو أكثر ولها وسيلة تواصل وباقٍ عليها أسبوعان.',
  '{}. Taller scores better': '{}. الأطول أعلى درجة',
  '{} leaves ': '{} تغادر القائمة ',
  '{} leave ': '{} تغادر القائمة ',
  '{} of {} sources read': 'قُرئ {} من {} مصدرًا',
  'All {} sources read': 'قُرئت كل المصادر ({})',
  '{} out': '{} بلا رد',
  'To look at: {}. ': 'للمراجعة: {}. ',
  'Open the post: {}': 'فتح المنشور: {}',
  'Add a date for: {}': 'إضافة موعد إلى: {}',
  'Not an event: {}': 'ليس فعالية: {}',
  'Show all {}': 'عرض الكل ({})',
  'Bring back {} hidden': 'إظهار المخفي ({})',
  '{}: {}, {}': '{}: {}، {}',
  '{}: read': '{}: قُرئ',
  ', {} new': '، الجديد {}',
  '{}: no record': '{}: لا سجل',
  'Last run {} at {}, Cairo time. Each strip is seven days: full is read, half is empty or failed, outline is no record.': 'آخر قراءة {} الساعة {} بتوقيت القاهرة. كل شريط سبعة أيام: الممتلئ قُرئ، والنصف فارغ أو فشل، والإطار بلا سجل.',
  ', last read {} {}': '، آخر قراءة {} {}',
  '{} visitors stated': '{} زائر وفق المعلن',
  'Found on {}': 'وُجدت في {}',
  '+{}': 'و{}',
  'to {}': 'إلى {}',
  'New {}': 'جديد: {}',
  'Seen {}': 'شوهدت {}',
  'Its source did not answer. Last seen {}, listed until {} unless it is read again': 'لم يرد مصدرها. شوهدت آخر مرة {}، وتبقى في القائمة حتى {} ما لم تُقرأ من جديد',
  '{}: starts at {}': '{}: تبدأ من {}',
  'capped at {} for this type': 'الحد الأقصى {} لهذا النوع',
  '{} attendance stated': 'الحضور المعلن {}',
  'Open the official page of {}': 'فتح الصفحة الرسمية: {}',
  'Add {} to Google Calendar': 'إضافة {} إلى تقويم Google',
  'Save {} to the shortlist in this browser': 'حفظ {} في مفضلة هذا المتصفح',
  '{} priority': 'أولوية {}',
  '{} of {} events': '{} من {} فعالية',
  'Download the {} shown as {}': 'تنزيل المعروض ({}) بصيغة {}',
  'Show {}': 'عرض {}',
  'Remove filter {}': 'إزالة التصفية: {}',
  'Forget {} no longer listed': 'حذف ما لم يعد في القائمة ({})',
  'Show all {} events': 'عرض كل الفعاليات ({})',
  '{}. {} at universities score 8.5 or more. Each mark is one event.': '{}. عدد ما يُقام في الجامعات بدرجة 8.5 أو أكثر: {}. كل علامة فعالية واحدة.',
  '{}, {}, score {}': '{}، {}، الدرجة {}',
  '{}, {}, best score {}': '{}، {}، أعلى درجة {}',
  '{}, score {}': '{}، الدرجة {}',
  ' best {}': ' أعلاها {}',
  'The map shows the {} strongest.': 'تعرض الخريطة أقوى {}.',
  'Not on the map: {}.': 'ليست على الخريطة: {}.',
  '{} without a city': '{} بلا مدينة',
  '{} online': '{} عبر الإنترنت',
  '{} {}, {}': '{} {}، {}',
  'Map of Egypt: {} in {}. Best scores: {}. {} The ranked list holds every event.': 'خريطة مصر: {} في {}. أعلى الدرجات: {}. {} القائمة المرتبة تضم كل الفعاليات.',
  'Clear {}, show all Egypt': 'إلغاء {} وعرض كل مصر',
  '{}: same city, same day, both scoring 6.0 or more': '{}: المدينة نفسها واليوم نفسه، ودرجة كل منهما 6.0 أو أكثر',
  '{} in a clash': '{} في تعارض',
  'Day {} of {}': 'اليوم {} من {}',
  'Under 6.0 ({})': 'أقل من 6.0 ({})',
  '{} more': '{} أخرى',
  'Now {}': 'الآن {}',
  'overdue, {}': 'فات موعدها، {}',
  '{} of {}': '{} من {}',
  'and {} more': 'و{} أخرى',
  'Exported {}': 'صُدّر {}',
  'Exported {}. Open the file to add them to a calendar.': 'صُدّر {}. افتحوا الملف لإضافتها إلى التقويم.',
  'no booth, {}': 'بلا ركن، {}',
  'was {}, event {}': 'كان {}، والفعالية {}',
  'last seen {}': 'شوهدت آخر مرة {}',
  'checked {}': 'فُحصت {}',
  'Why {}: ': 'لماذا {}: ',
  'first {}, last {} {}': 'أول مرة {}، وآخر مرة {} {}',
  '{} stated on ': '{} وفق ',
  '{} in {}': '{} في {}',
  '{} was ': '{}: كان ',
  'Noticed {}': 'لوحظ {}',
  'Your draft for {} is kept': 'مسودتك بشأن {} محفوظة',
  '{} theme': 'المظهر: {}',
  '{} in the run before': '{} في القراءة السابقة',
  'last read properly {}': 'آخر قراءة سليمة {}',
  '{} s': '{} ث',
  '{} not opened again': '{}، لم تُفتح من جديد',
  'Last run {}, {} Cairo time': 'آخر قراءة {}، {} بتوقيت القاهرة',
  ', {} ago': '، قبل {}',
  '. {} to look at.': '. للمراجعة: {}.',
  '{} to look at': 'للمراجعة: {}',
  '{} from a source that did not answer. Each leaves the list {} days after it was last seen, the first after {}.': '{} من مصدر لم يرد. تغادر كل منها القائمة بعد {} أيام من آخر مشاهدة، وأولاها بعد {}.',
  'The map is drawn flat because {}.': 'الخريطة مسطحة لأن {}.',
  'Download the {} shown': 'تنزيل المعروض ({})',
  'Download all {} events': 'تنزيل كل الفعاليات ({})',
  'The run stopped at: {}.': 'توقفت القراءة عند: {}.',
  'Done: {}, {} new, {} removed.': 'انتهت القراءة: {}، الجديد {}، والمحذوف {}.',
  ' Failed: {}.': ' لم يُقرأ: {}.',
  '{}. This takes one to three minutes.': '{}. يستغرق هذا من دقيقة إلى ثلاث دقائق.',
  'Added "{}". {} on the radar.': 'أُضيفت «{}». في القائمة الآن {}.',
  '{} marks this event as canceled.': 'تشير {} إلى أن هذه الفعالية أُلغيت.',
  'That page lists {}. Open the one you want and clip it, or fill in the date yourself.': 'تضم الصفحة {}. افتحوا الفعالية المطلوبة والتقطوها، أو أدخلوا الموعد بأنفسكم.',
  '{} shows: {}. Compare it with the Cairo time below.': 'المعروض في {}: {}. قارنوه بتوقيت القاهرة أدناه.',
  '{} did not give: {}. ': 'لم يُذكر في {}: {}. ',
  'Refresh it and clip again, or fill them in from what the organizer wrote.': 'أعيدوا تحميلها والتقطوها مرة أخرى، أو أكملوها مما كتبه المنظم.',
  'Fill them in from what the organizer wrote.': 'أكملوها مما كتبه المنظم.',
  'Shared from {}. ': 'مشاركة من {}. ',
  'No https link came with it. ': 'لم يصل معها رابط https. ',
  'Add the date and place from what the organizer wrote.': 'أضيفوا الموعد والمكان مما كتبه المنظم.',
  'Show {} on the map': 'عرض {} على الخريطة',
  'Check this field: {}.': 'راجعوا هذا الحقل: {}.',
  '“{}”': '«{}»',
  '{} on Horizon': 'في قائمة «لاحقًا»: {}',
};
// Latin text inside an Arabic sentence is set apart, so it cannot turn the words round it.
const bidi = (x) => (RTL && x && /[A-Za-z]/.test(x) ? `\u2068${x}\u2069` : x);
function T(phrase, ...values) {
  const key = typeof phrase === 'string' ? phrase : phrase.join('{}');
  const text = RTL && Object.hasOwn(AR, key) ? AR[key] : key;
  let at = 0;
  return typeof phrase === 'string' ? text : text.replace(/\{(\d?)\}/g, (_, n) => bidi(values[n || at++]));
}
// One, two, three to ten, then eleven and up, where the last loses its ending for zero and whole hundreds.
const COUNTED = {
  event: ['فعالية واحدة', 'فعاليتان', 'فعاليات', 'فعالية'], day: ['يوم واحد', 'يومان', 'أيام', 'يومًا'], source: ['مصدر واحد', 'مصدران', 'مصادر', 'مصدرًا'],
  contact: ['وسيلة تواصل', 'وسيلتا تواصل', 'وسائل تواصل', 'وسيلة تواصل'], place: ['مكان واحد', 'مكانان', 'أماكن', 'مكانًا'], organizer: ['منظم واحد', 'منظمان', 'منظمين', 'منظمًا'],
  clash: ['تعارض واحد', 'تعارضان', 'تعارضات', 'تعارضًا'], 'more date': ['موعد آخر', 'موعدان آخران', 'مواعيد أخرى', 'موعدًا آخر'], 'unchanged page': ['صفحة لم تتغير', 'صفحتان لم تتغيرا', 'صفحات لم تتغير', 'صفحة لم تتغير'],
};
function counted(n, word, after) {
  const [one, two, few, many] = COUNTED[word], rest = n % 100;
  if (n === 1) return one;
  if (n === 2) return after ? two.replace(/ان(?= |$)/g, 'ين').replace('تا ', 'تي ') : two;
  return `${n} ${rest > 2 && rest < 11 ? few : rest > 10 ? many : many.replace('ًا', '')}`;
}
const VIEWS = { cards: T`Cards`, map: T`Map`, table: T`Table`, clash: T`Conflicts`, calendar: T`Calendar`, leads: T`Leads` };
const THEMES = { night: T`Night`, oled: T`OLED black`, day: T`Daylight` };
const SORTS = { score: T`Highest score`, due: T`Pitch deadline`, date: T`Soonest first`, title: T`Title A to Z`, city: T`City A to Z` };
const MONTHS = T`Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec`.split(' ');
const DAYS = T`Sat Sun Mon Tue Wed Thu Fri`.split(' ');
const NO_CITY = 'City not stated'; // also a value in the address, so it is translated where it is shown
const ONLY = { due: T`Pitch this week`, pitch: T`Ready to pitch`, star: T`Shortlist, this browser only`, draft: T`Has a draft`, new: T`New this week`, moved: T`Changed this week` };
const TABS = ['cards', 'map', 'calendar']; // a phone shows these three and More
const LEAD = 14; // an organizer needs two weeks, so the last day to pitch is the start minus 14 days
const KEPT = 7; // the run drops an event this many days after its source last showed it
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const mouse = matchMedia('(hover: hover) and (pointer: fine)');

let radar, byKey, today, clashes, pairs, launch;
let state = {};
let calDay;
let onlyClashes = false;
let opener;
let shownNow = [];

/* ---------- small helpers ---------- */

function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('aria-') && typeof v === 'boolean') { el.setAttribute(k, v); continue; }
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k.startsWith('--')) el.style.setProperty(k, v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return put(el, children);
}

// Lets callers write `condition && node` without printing "false".
function put(el, children) {
  el.replaceChildren(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}

function icon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + id);
  svg.setAttribute('aria-hidden', 'true');
  if (['prev', 'next', 'open'].includes(id)) svg.setAttribute('class', 'turns'); // arrows point the other way in Arabic
  svg.append(use);
  return svg;
}

const store = {
  get(k) { try { return localStorage.getItem('radar.' + k) || ''; } catch (e) { return ''; } },
  set(k, v) { try { localStorage.setItem('radar.' + k, v); } catch (e) { /* private mode */ } },
};

const isWeb = (url) => /^https?:\/\//i.test(url || '');
const out = (url, ...label) => (isWeb(url)
  ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, ...label)
  : h('span', null, ...label));
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; } };
// `after` marks a count that follows a preposition or a verb, which changes the Arabic form for two.
const plural = (n, word, after) => (RTL ? counted(n, word, after) : `${n} ${word}${n === 1 ? '' : word.endsWith('sh') ? 'es' : 's'}`);

const fold = (s) => (s || '').normalize('NFKD').toLowerCase()
  .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
  .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => d.charCodeAt(0) & 15)
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

function toast(text, ms = 2600) {
  const t = $('#toast');
  t.classList.remove('on');
  void t.offsetWidth; // restarts the entrance when one message follows another
  t.replaceChildren(h('i', { 'aria-hidden': 'true' }), h('span', { dir: 'auto' }, text));
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), ms);
}

async function copy(text, button, said = T`Copied`) {
  try {
    await navigator.clipboard.writeText(text);
    toast(said, said === T`Copied` ? undefined : 5000);
    if (button.dataset.label) return;
    button.dataset.label = button.textContent;
    button.replaceChildren(icon('check'), T`Copied`);
    setTimeout(() => { button.replaceChildren(button.dataset.label); delete button.dataset.label; }, 1500);
  } catch (e) { toast(T`Copy was blocked. Select the text and copy it.`); }
}

function download(name, type, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// The shortlist lives in this browser. A link with ?ids= carries it to a teammate.
const stars = () => new Set(store.get('stars').split('.').filter(Boolean));
const keepStars = (ids) => store.set('stars', [...ids].join('.'));

/* ---------- dates: strings in the file are already Cairo time ---------- */

const dayOf = (iso) => (iso ? Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5 : null);
const parts = (day) => {
  const d = new Date(day * 864e5);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: (day + 5) % 7 };
};
const weekOf = (day) => day - ((day + 5) % 7);
const shortDay = (day) => { const p = parts(day); return `${p.d} ${MONTHS[p.m]}`; };
const longDay = (day) => `${DAYS[parts(day).w]} ${shortDay(day)}`;
const clock = (iso) => (iso && iso.length > 10 ? iso.slice(11, 16) : '');
const monthName = (ym) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;

function range(a, b) {
  if (a === b) return shortDay(a);
  const p = parts(a), q = parts(b);
  return p.m === q.m ? T`${p.d} to ${q.d} ${MONTHS[q.m]}` : T`${shortDay(a)} to ${shortDay(b)}`;
}

function hours(e) {
  if (!e.has_time) return '';
  const from = clock(e.start), to = clock(e.end);
  return to && to !== from ? T`${from} to ${to}` : from;
}

function until(e) {
  const days = e.from - today;
  if (hasEnded(e)) return T`ended`;
  if (days < 0) return T`on now`;
  return [T`today`, T`tomorrow`][days] || T`in ${plural(days, 'day', true)}`;
}

function hasEnded(e) {
  if (e.to === null) return false;
  if (clock(e.end)) return Date.parse(e.end) < Date.now();
  return e.to < today;
}

/* ---------- load ---------- */

// A page left open asks for the version of the list when someone comes back to it, and reads the list only if it is another one.
let version = null, looked = 0;
async function lookForNew() {
  if (document.hidden || !radar || running || !version || Date.now() - looked < 10 * 6e4 || $('dialog[open]')) return;
  looked = Date.now();
  const tag = await fetch('events.json', { method: 'HEAD', cache: 'no-cache' }).then((res) => res.ok && res.headers.get('etag'), () => null);
  if (!tag || tag === version || $('dialog[open]')) return;
  const was = radar.events.length;
  await load();
  toast(T`A newer list is here: ${plural(radar.events.length, 'event')}, ${was} before`, 5000);
}

async function load() {
  // The page takes its shape before the list arrives, so nothing jumps when it does.
  const first = new URLSearchParams(location.search).get('view');
  document.body.dataset.view = VIEWS[first] ? first : 'cards';
  document.body.classList.remove('broken');
  buildNav();
  $('#nav').inert = true;
  try {
    // 'no-cache' asks the host "changed since?". An unchanged list answers 304 and is not sent again.
    const res = await fetch('events.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    radar = await res.json();
    version = res.headers.get('etag');
    looked = Date.now();
  } catch (err) {
    $('#view').className = '';
    document.body.classList.add('broken');
    $('#view').replaceChildren(h('div.empty', { role: 'alert' }, h('h2', null, T`The list did not load`),
      h('p', null, navigator.onLine ? T`events.json answered with: ${err.message}.` : T`This device is offline, and no earlier list is saved here.`),
      h('button.btn.main', { type: 'button', onclick: load }, T`Try again`)));
    return;
  }
  const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  today = dayOf(cairo);

  const all = [...radar.events, ...radar.horizon];
  const seen = {};
  for (const e of all) seen[e.id] = (seen[e.id] || 0) + 1;
  byKey = new Map();
  for (const e of all) {
    // Two editions announced on one page share an id, so the date keeps their links apart.
    e.key = seen[e.id] > 1 ? `${e.id}-${(e.start || '').slice(0, 10)}` : e.id;
    e.published = e.title;
    e.title = wordsOf(e.title);
    e.from = dayOf(e.start);
    e.to = Math.max(dayOf(e.end) ?? e.from, e.from);
    if (e.from === null) e.to = null;
    e.tier = e.is_flagship ? 'flag' : e.priority.toLowerCase();
    e.zone = zoneOf(e.city);
    e.text = fold([e.title, e.venue, e.city, T(e.city || ''), e.organizer.name, e.category, T(e.category), e.description].join(' '));
    byKey.set(e.key, e);
  }
  findClashes(radar.events);
  // Everything found on the first day would count as new, so that day is left out.
  launch = radar.events.reduce((m, e) => Math.min(m, dayOf(e.first_seen)), today);

  readDrafts();
  $('#nav').inert = false;
  buildKpis();
  buildFresh();
  buildFilters();
  showTiles.place = null;
  buildQueue();
  buildHorizon();
  buildHealth();
  readUrl();
  syncDrawer();
  if (draft) drawDock();
  document.body.classList.add('ready');
  const mine = radar.events.filter((e) => e.changed && stars().has(e.id));
  if (mine.length) toast(mine.length === 1 ? T`On your shortlist, changed: ${iso(mine[0].title)}` : T`${mine.length} events on your shortlist changed.`, 8000);
}

// A clash is two events scoring 6.0 or more, in one city, on the same day.
function findClashes(events) {
  clashes = new Map();
  pairs = [];
  const pool = events.filter((e) => e.score >= 6 && e.city && !e.is_online);
  pool.forEach((a, i) => pool.slice(i + 1).forEach((b) => {
    if (a.city !== b.city || a.from > b.to || b.from > a.to) return;
    pairs.push([a, b, Math.max(a.from, b.from, today)]);
    clashes.set(a, [...(clashes.get(a) || []), b]);
    clashes.set(b, [...(clashes.get(b) || []), a]);
  }));
}

// How much a clash costs: two events worth pitching first, one of them, or neither.
const SEVERITY = [T`Minor`, T`Serious`, T`Major`];
const severity = (a, b) => (a.priority === 'High') + (b.priority === 'High');
const worst = (e) => Math.max(...clashes.get(e).map((o) => severity(e, o)));
const clashName = (e) => T`${SEVERITY[worst(e)]} clash`;
const clashSays = (e) => {
  const others = [...(clashes.get(e) || [])].sort(ORDER.score);
  return others.length ? T`Clashes with ${iso(others[0].title)}` + (others.length > 1 ? T` and ${others.length - 1} more` : '') : '';
};

/* ---------- URL is the state ---------- */

const KEYS = ['view', 'q', 'city', 'zone', 'cat', 'src', 'pri', 'flag', 'only', 'ids', 'when', 'sort', 'cal'];
const DEFAULTS = { view: 'cards', sort: 'score' };

// Two selects stand for two address keys each: Place is a city or an area, Priority is a level or the flagships.
const SHOWS = { city: () => (state.zone ? 'z:' + state.zone : state.city), pri: () => (state.flag ? 'flag' : state.pri) };
const MEANS = {
  city: (v) => (v.startsWith('z:') ? { zone: v.slice(2), city: '' } : { city: v, zone: '' }),
  pri: (v) => (v === 'flag' ? { flag: '1', pri: '' } : { pri: v, flag: '' }),
};
const whenName = (v) => (v === 'week' ? T`This week` : v.length === 7 ? monthName(v) : longDay(dayOf(v)));

function syncFields() {
  const f = $('#filters').elements;
  for (const k of ['q', 'city', 'when', 'pri', 'only', 'cat', 'src', 'sort']) {
    const v = SHOWS[k] ? SHOWS[k]() : state[k];
    // A single day comes from a link, so the list of months gets it only then.
    if (k === 'when' && v && ![...f.when.options].some((o) => o.value === v)) f.when.append(h('option', { value: v }, whenName(v)));
    if (f[k].value !== v) f[k].value = v;
    f[k].parentElement.classList.toggle('set', Boolean(v) && v !== DEFAULTS[k]);
  }
}

function readUrl() {
  const p = new URLSearchParams(location.search);
  state = {};
  for (const k of KEYS) state[k] = p.get(k) || DEFAULTS[k] || '';
  if (!VIEWS[state.view]) state.view = 'cards';
  if (!SORTS[state.sort]) state.sort = 'score';
  if (!ONLY[state.only]) state.only = '';
  if (!ZONES[state.zone]) state.zone = '';
  if (!/^(week|\d{4}-\d{2}(-\d{2})?)$/.test(state.when)) state.when = '';
  // An area with one city in it is that city.
  const alone = { cairo: 'Cairo', giza: 'Giza', none: NO_CITY }[state.zone];
  if (alone) { state.city = alone; state.zone = ''; }
  if (RTL && !p.has('lang')) history.replaceState(history.state, '', urlFor(state, openKey()));
  syncFields();
  render();
}

function urlFor(next, event) {
  const p = new URLSearchParams();
  for (const k of KEYS) if (next[k] && next[k] !== DEFAULTS[k]) p.set(k, next[k]);
  if (event) p.set('e', event);
  if (RTL || store.get('lang') === 'ar') p.set('lang', LANG);
  const s = p.toString();
  return location.pathname + (s ? '?' + s : '');
}

function set(change, push) {
  if (afterLeaving(() => set(change, push))) return;
  Object.assign(state, change);
  history[push ? 'pushState' : 'replaceState'](null, '', urlFor(state));
  syncFields();
  render();
}

const isNew = (e) => dayOf(e.first_seen) > launch && dayOf(e.first_seen) > today - 7;
// A way to write to someone. A TED profile or an organizer's page only says who they are.
const reaches = (c) => ['email', 'whatsapp', 'facebook', 'instagram'].includes(c.type);
const reach = (e) => e.organizer.contacts.filter(reaches);
const pitchBy = (e) => (e.from === null ? null : e.from - LEAD);
const inTimeToPitch = (e) => e.from !== null && !e.is_online && pitchBy(e) >= today;
const PICKS = {
  new: isNew,
  moved: (e) => Boolean(e.changed),
  pitch: (e) => e.score >= 6 && inTimeToPitch(e) && reach(e).length > 0,
  due: (e) => PICKS.pitch(e) && pitchBy(e) <= today + 6,
  star: (e) => stars().has(e.id),
  draft: (e) => hasDraft(e),
};
const inWeek = (e) => e.from <= today + 6 && e.to >= today;

const onDay = (e, day) => e.from <= day && e.to >= day;
function inTime(e) {
  if (state.when === 'week') return inWeek(e);
  return state.when.length === 10 ? onDay(e, dayOf(state.when)) : e.start.startsWith(state.when);
}

function matches(e, anywhere) {
  const words = fold(state.q).split(' ').filter(Boolean);
  return (anywhere === true || inPlace(e))
    && (!state.cat || e.category === state.cat)
    && (!state.src || e.sources.some((s) => s.name === state.src))
    && (!state.pri || e.priority === state.pri)
    && (!state.flag || e.is_flagship)
    && (!state.only || PICKS[state.only](e))
    && (!state.ids || state.ids.split('.').includes(e.id))
    && (!state.when || inTime(e))
    && words.every((w) => e.text.includes(w));
}

const ORDER = {
  score: (a, b) => b.score - a.score || a.from - b.from,
  // Deadlines still ahead come first, the nearest on top.
  due: (a, b) => inTimeToPitch(b) - inTimeToPitch(a) || a.from - b.from || b.score - a.score,
  date: (a, b) => a.from - b.from || b.score - a.score,
  title: (a, b) => a.title.localeCompare(b.title),
  city: (a, b) => !a.city - !b.city || T(a.city || '').localeCompare(T(b.city || '')) || b.score - a.score,
};

/* ---------- fixed parts of the page ---------- */

const ARABIC = /[\u0600-\u06ff]/;
const langOf = (text) => (ARABIC.test(text) ? 'ar' : RTL ? 'en' : null);
// Keeps a name in its own direction inside a sentence that is plain text, such as a message or a tooltip.
const iso = (text) => `\u2068${text}\u2069`;
// Emoji in a title are decoration by the poster, so the lists show the words alone.
const wordsOf = (title) => title.replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2B50\uFE0F\u200D]/gu, ' ').replace(/\s+/g, ' ').trim() || title;
const named = (tag, e, props) => h(tag, { dir: 'auto', lang: langOf(e.title), ...props }, soft(e.title));
// TEDxFrenchUniversityinEgypt may break between its words, never inside one.
const soft = (title) => (/\S{15}/.test(title) ? title.split(/(?<=[a-z]{2})(?=[A-Z])/).flatMap((part, i) => (i ? [document.createElement('wbr'), part] : part)) : title);
const inPlace = (e) => (!state.city || (e.city || NO_CITY) === state.city) && (!state.zone || e.zone === state.zone);
const placeName = () => T(state.zone ? ZONES[state.zone][0] : state.city || 'all Egypt');
const cityOf = (e) => T(e.city || NO_CITY);
const cityDot = (zone) => h('i.dot.z-' + zone, { 'aria-hidden': 'true' });

/* ---------- the strip on top: what to pitch, for the chosen place ---------- */

const timeLeft = (e) => { const left = pitchBy(e) - today; return left < 0 ? T`overdue` : left ? T`${plural(left, 'day')} left` : T`last day`; };
const byChip = (e) => h('span.by' + (PICKS.due(e) ? '.now' : ''), null, T`Pitch by ${shortDay(pitchBy(e))}`, h('span', null, timeLeft(e)));

function showTiles() {
  const place = state.city + '/' + state.zone;
  if (showTiles.place === place) return;
  showTiles.place = place;
  const here = radar.events.filter((e) => inPlace(e) && !hasEnded(e));
  showReady(here);
  showMini();
  showTrust();
}

// Strongest first among the events whose last day to pitch is within a week. With fewer than four of those, the nearest deadlines, so the tile is never near empty.
function showReady(here) {
  const due = here.filter(PICKS.due).sort(ORDER.score), open = here.filter(PICKS.pitch).sort(ORDER.due), busy = due.length > 3, id = busy ? 'due' : 'pitch', all = busy ? due : open;
  put($('#ready'), [
    h('button.cap', { type: 'button', 'data-f': 'ready', title: T`Scores 6.0 or more, in person, with an email, WhatsApp, Facebook or Instagram`, onclick: () => set(state.only === id ? { only: '' } : { ...NO_FILTER, only: id }) },
      h('h2', null, busy ? T`Ready to pitch this week` : T`Next to pitch`), h('b', null, String(all.length)), icon('next')),
    all.length ? h('ol', null, all.slice(0, 6).map((e) => h('li', null,
      h('b.num.' + e.tier, null, h('span.sr', null, T`Score `), e.score.toFixed(1)),
      named('button.name', e, { type: 'button', 'data-f': 'ready-' + e.key, title: e.title, onclick: () => openEvent(e) }),
      h('p.line', null, byChip(e), h('span.meta', null, typeMark(e), h('span', null, cityOf(e)))),
      h('button.pitch-it', { type: 'button', 'aria-label': T`Write a pitch for ${e.title}`, title: T`Write a pitch`, onclick: () => openDock(e) }, icon('pen'))))) : h('p.meta', null, T`Nothing in ${placeName()} scores 6.0 or more with a contact and two weeks to go.`)]);
}

// Each dot is a place, as large as its best score.
// The first screen's Egypt: one beam for each listed event with a known city. It is a picture of the list, and a way into the map.
const world = { api: null, pad: [0, 0, 0, 0], tips: new Map(), off: [0, 0] };
function showMini() {
  const list = radar.events.filter((e) => PLACES[e.city] && !hasEnded(e)).sort(ORDER.score), cities = new Map();
  for (const e of list) cities.set(e.city, [...(cities.get(e.city) || []), e]);
  const named = [...cities].filter(([city, ev]) => inPlace(ev[0]) && (ev[0].score >= 8.5 || ev.length > 4)).slice(0, 7);
  world.tips = new Map(named.map(([city, ev]) => [city, { tier: ev[0].tier, n: String(ev.length) }]));
  const shown = list.filter(inPlace).length;
  put($('#mini'), [!world.up && still(), h('span.cap', null, h('b', null, T`Map`), icon('next')), h('small', null, T`${plural(shown, 'event')}. Taller scores better`)]);
  const beams = list.map((e) => ({ city: e.city, score: e.score, tier: e.tier, dim: !inPlace(e) }));
  if (world.api) { world.api.show(beams, state.city); return; }
  world.beams = beams;
  if (!world.asked) { world.asked = true; (window.requestIdleCallback || setTimeout)(() => withStage().then(raiseWorld), { timeout: 1500 }); }
}

function raiseWorld() {
  const canvas = $('#world'), box = $('#mini');
  if (!stage || world.api) return;
  // Where the open window in the strip is on the canvas. Read when something changes size, never while drawing.
  const fit = () => { const c = canvas.getBoundingClientRect(), m = box.getBoundingClientRect(); if (!c.width) return; if (!m.width) { world.off = [0, 0, 0, 0]; world.pad = [0, 0, c.height * 0.3, c.width * 0.42]; return; } world.off = [m.left - c.left, m.top - c.top, m.width, m.height]; world.pad = [m.top - c.top, c.right - m.right, c.bottom - m.bottom, m.left - c.left]; };
  fit();
  const sized = new ResizeObserver(fit); sized.observe(box); sized.observe(canvas);
  world.api = stage.add(canvas, 'field', { events: world.beams, focus: state.city, pad: () => world.pad, names: (...at) => { if (!world.up) { world.up = true; setTimeout(() => box.querySelector('.still')?.remove()); } nameCities(...at); } });
  // Scrolling away lowers the camera towards the ground, so the page seems to rise over the country.
  addEventListener('scroll', () => { if (!calm.matches && scrollY < 700) world.api.sink(scrollY / 560); }, { passive: true });
  new MutationObserver(() => { world.ink = null; }).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  document.fonts.addEventListener('loadingdone', () => { world.ink = null; });
  if (!matchMedia('(hover: hover)').matches) return;
  const deck = $('#deck');
  deck.addEventListener('pointermove', (ev) => { if (!calm.matches) world.api.look((ev.clientX / innerWidth) * 2 - 1, (ev.clientY / innerHeight) * 4 - 1); });
  deck.addEventListener('pointerleave', () => { if (!calm.matches) world.api.look(0, 0); });
  box.addEventListener('pointerenter', () => { if (!calm.matches) world.api.pulse(); });
}

// City names stand on their tallest beam. A name that would cover a stronger one stays away. They are drawn into the scene's own canvas:
// as elements that move, they made the browser sort every layer of the page again on each frame.
function nameCities(c, list, dpr) {
  const [left, top, W, H] = world.off, taken = [[0, 8, 76]], at = new Map(list.map((p) => [p.name, p])), ink = world.ink ||= readInk();
  if (!W) return;
  for (const [city, tip] of world.tips) {
    const p = at.get(city);
    if (!p) continue;
    const key = `${city} ${tip.n} ${dpr}`, tag = ink.tags.get(key) || cityTag(city, tip, dpr, ink), w = tag.width / dpr;
    ink.tags.set(key, tag);
    const x = clampTo(p.x - left - w / 2, 4, W - w - 4), y = Math.max(p.y - top - 27, 2);
    if (y > H - 46 || p.x < left || p.x > left + W || taken.some(([a, b, far]) => x < a + far + 6 && x + w + 6 > a && Math.abs(y - b) < 22)) continue;
    taken.push([x, y, w]);
    c.drawImage(tag, Math.round((left + x) * dpr), Math.round((top + y) * dpr));
  }
}
// One name, drawn once. Setting a font on a canvas in the page makes the browser work out the style of the whole page, so this one is not in it.
function cityTag(city, tip, dpr, ink) {
  const tag = new OffscreenCanvas(1, 1), c = tag.getContext('2d'), name = T(city), font = (f) => { c.font = f; };
  font(ink.bold); const first = c.measureText(name).width;
  font(ink.text); const w = first + c.measureText(tip.n).width + 20, n = w - first - 19;
  tag.width = Math.ceil(w * dpr); tag.height = Math.ceil(21 * dpr);
  c.scale(dpr, dpr); c.textBaseline = 'middle'; c.textAlign = 'left';
  c.globalAlpha = 0.82; c.fillStyle = ink.bg; c.beginPath(); c.roundRect(0, 0, w, 21, 5); c.fill(); c.globalAlpha = 1;
  font(ink.bold); c.fillStyle = ink[tip.tier]; c.fillText(name, RTL ? 12 + n : 7, 11);
  font(ink.text); c.fillStyle = ink.soft; c.fillText(tip.n, RTL ? 7 : 12 + first, 11);
  return tag;
}
function readInk() {
  const css = getComputedStyle(document.documentElement), get = (k) => css.getPropertyValue(k).trim();
  return { tags: new Map(), bg: get('--bg'), soft: get('--soft'), flag: get('--amber-ink'), high: get('--blue-ink'), medium: get('--ink'), low: get('--soft'), bold: "600 13px 'Readex Pro'", text: "400 13px 'Readex Pro'" };
}
const clampTo = (x, a, b) => Math.min(Math.max(x, a), b);

// Sources that did not answer while their earlier events are still listed, and when those events leave.
const stales = () => radar.sources.filter(isSick).map((s) => {
  const list = radar.events.filter((e) => e.is_last_seen && e.sources.some((x) => x.name === s.name));
  return { s, n: list.length, until: Math.min(...list.map((e) => dayOf(e.last_seen))) + KEPT };
}).filter((x) => x.n).sort((a, b) => b.n - a.n);
const countdown = (x) => { const left = x.until - today; return left < 0 ? T`at the next run` : left ? T`in ${plural(left, 'day', true)}` : T`today`; };

function showTrust() {
  const all = [...radar.sources].sort(byHealth), sick = all.filter(isSick).length, old = stales()[0];
  const strip = () => h('span.ticks', { 'aria-hidden': 'true' }, all.slice().reverse().map((s) => h('i' + (isSick(s) ? '.bad' : ''), { title: T`${shortSource(s)}: ${T(statusOf(s)).toLowerCase()}` })));
  const warn = (x) => [h('b', null, T`${shortSource(x.s)} ${T(statusOf(x.s)).toLowerCase()}. `), x.n === 1 ? T`${plural(x.n, 'event')} leaves ` : T`${plural(x.n, 'event')} leave `, h('b', null, countdown(x)), h('span.wide', null, COMMA + shortDay(x.until))];
  put($('#trust'), [h('span.cap', null, h('b', null, T`${all.length - sick} of ${all.length} sources read`), icon('next')), strip(), old && h('span.warn', null, warn(old))]);
  $('#stale').hidden = !old;
  if (old) put($('#stale'), [icon('warn'), h('span', null, warn(old))]);
}

function buildNav() {
  const tab = (id, label, cls, run) => h('button' + cls, { type: 'button', 'data-view': id, onclick: run }, icon(id), h('span', null, label));
  $('#nav').replaceChildren(
    ...Object.entries(VIEWS).map(([id, label]) => tab(id, label, TABS.includes(id) ? '' : '.tab-wide', () => { set({ view: id }, state.view !== id); scrollTo(0, 0); })),
    tab('more', T`More`, '.tab-more', openMore));
}

// What each number counts, and the filter a press turns on. They count the chosen place.
const KPIS = {
  total: [() => true, {}, T`Show every event here`, () => T`events`],
  high: [(e) => e.priority === 'High', { pri: 'High' }, T`Score 8.5 or more`, () => [T`high`, h('span.wide', null, T` priority`)]],
  flag: [(e) => e.is_flagship, { flag: '1' }, T`Named on the flagship watchlist`, () => T`flagships`],
  week: [(e) => inWeek(e), { when: 'week' }, T`On in the next seven days`, () => T`this week`],
};
const NO_FILTER = { q: '', cat: '', src: '', pri: '', flag: '', only: '', ids: '', when: '' };
const kpiOn = { flag: () => state.flag === '1', high: () => state.pri === 'High', week: () => state.when === 'week' };

function buildKpis() {
  $('#kpis').replaceChildren(...Object.entries(KPIS).map(([id, [, change, hint, label]]) => h('button.kpi.' + id, {
    type: 'button', 'data-kpi': id, 'data-f': 'kpi-' + id, title: hint,
    onclick: () => set(id === 'total' ? NO_FILTER : { pri: '', flag: '', only: '', when: '', ...(kpiOn[id]() ? {} : change) }),
  }, h('b'), h('span', null, label()))));
}

function showKpis() {
  const here = radar.events.filter(inPlace);
  for (const [id, [test]] of Object.entries(KPIS)) {
    const button = $(`.kpi.${id}`), b = button.firstChild, was = b.textContent, n = here.filter(test).length;
    if (id in kpiOn) button.setAttribute('aria-pressed', kpiOn[id]());
    if (was !== String(n)) roll(b, was === '' ? n : +was, n);
  }
}

// A number that changed counts over to its new value. The first one is simply there.
function roll(el, from, to) {
  el.goal = to;
  el.textContent = String(to);
  if (from === to || calm.matches || document.hidden) return;
  const began = performance.now();
  const step = (now) => {
    if (el.goal !== to) return;
    const t = Math.min((now - began) / 320, 1);
    el.textContent = String(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// When the list was read, and how many sources did not answer.
function buildFresh() {
  const made = radar.generated_at, sick = radar.sources.filter(isSick), age = today - dayOf(made);
  const said = ['Blocked', 'Failed', 'Dropped'].map((k) => [k, sick.filter((s) => statusOf(s) === k).length]).filter(([, n]) => n);
  $('#fresh').classList.toggle('bad', sick.length > 0);
  put($('#fresh'), [h('i', { 'aria-hidden': 'true' }),
    h('span', null, h('span.wide', null, T`Updated `), h('b', null, age ? shortDay(dayOf(made)) + COMMA + clock(made) : clock(made))),
    h('span', null, said.length ? [h('span.wide', null, said.map(([k, n], i) => (i ? COMMA : '') + T`${i ? n : plural(n, 'source')} ${T(k).toLowerCase()}`).join('')), h('span.narrow', null, T`${plural(sick.length, 'source')} out`)] : T`all sources read`)]);
  $('#fresh').title = T`Cairo time. ` + (sick.length ? T`To look at: ${sick.map((s) => T`${shortSource(s)} (${T(statusOf(s)).toLowerCase()})`).join(COMMA)}. ` : '') + T`Opens the source list.`;
}

const isoDay = (day) => new Date(day * 864e5).toISOString().slice(0, 10);
function buildFilters() {
  const ev = radar.events, f = $('#filters').elements;
  const count = (values) => {
    const m = new Map();
    for (const v of values) m.set(v, (m.get(v) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const option = ([v, n, label = v]) => h('option', { value: v }, T`${label} (${n})`);
  const inWords = ([v, n]) => option([v, n, T(v)]);
  const fill = (name, blank, rows) => f[name].replaceChildren(h('option', { value: '' }, blank), ...rows.flat());
  const areas = Object.entries(ZONES).filter(([id]) => ['north', 'delta', 'south'].includes(id)).map(([id, [label]]) => ['z:' + id, ev.filter((e) => e.zone === id).length, T(label)]).filter(([, n]) => n);
  fill('city', T`All Egypt`, [h('optgroup', { label: T`Cities` }, count(ev.map((e) => e.city || NO_CITY)).map(inWords)), h('optgroup', { label: T`Areas` }, areas.map(option))]);
  fill('when', T`Any date`, [option(['week', ev.filter(inWeek).length, T`This week`]), count(ev.map((e) => e.start.slice(0, 7))).sort((a, b) => a[0].localeCompare(b[0])).map(([ym, n]) => option([ym, n, monthName(ym)]))]);
  fill('pri', T`Any priority`, [option(['flag', ev.filter((e) => e.is_flagship).length, T`Flagships`]), ['High', 'Medium', 'Low'].map((p) => inWords([p, ev.filter((e) => e.priority === p).length]))]);
  fill('only', T`Any status`, Object.entries(ONLY).map(([v, l]) => option([v, ev.filter(PICKS[v]).length, l])));
  fill('cat', T`All types`, count(ev.map((e) => e.category)).map(inWords));
  fill('src', T`All sources`, count(ev.flatMap((e) => [...new Set(e.sources.map((s) => s.name))])).map(([v, n]) => option([v, n, sourceName(v)])));
  f.sort.replaceChildren(...Object.entries(SORTS).map(([v, l]) => h('option', { value: v }, l)));
}

/* ---------- below the list: posts that need a date, and events far ahead ---------- */

const dropped = () => new Set(store.get('not-events').split('\n').filter(Boolean));

// Posts the run could not date. A person opens one, adds the date, or says it is no event. Nothing here is counted.
let wholeQueue = false;
function buildQueue() {
  const box = $('#queue'), gone = dropped(), list = radar.review.filter((r) => isWeb(r.url)), open = list.filter((r) => !gone.has(r.url));
  box.hidden = !list.length;
  // Some posts are typed in letters meant for formulas. The plain form reads the same and a screen reader can say it.
  const words = (r) => wordsOf(r.title || r.url).normalize('NFKC');
  const hide = (r) => { store.set('not-events', [...dropped(), r.url].filter((u) => radar.review.some((x) => x.url === u)).join('\n')); buildQueue(); toast(T`Hidden in this browser`); };
  const shown = wholeQueue ? open : open.slice(0, 6);
  put(box, [h('header', null, h('h2', null, T`Needs a date`, h('span', null, String(open.length))), h('p', null, T`Posts that look like events but state no date RADAR could read. Not counted above.`)),
    open.length ? h('ul', null, shown.map((r) => h('li', null,
      h('p', { dir: 'auto', lang: langOf(words(r)) }, words(r)), h('small', null, sourceName(r.source)),
      h('div.acts', null, h('a.btn', { href: r.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': T`Open the post: ${words(r)}` }, T`Open post`, icon('open')),
        h('button.btn', { type: 'button', 'aria-label': T`Add a date for: ${words(r)}`, onclick: () => openTeam({ title: words(r).slice(0, 200), url: r.url, notes: [T`Open the post, then fill in the date and place it states.`] }) }, T`Add date`),
        h('button.btn.plain', { type: 'button', 'aria-label': T`Not an event: ${words(r)}`, onclick: () => hide(r) }, T`Not an event`))))) : h('p.meta', null, T`The queue is clear in this browser.`),
    h('div.acts', null,
      open.length > 6 && h('button.btn', { type: 'button', 'data-f': 'queue-all', 'aria-expanded': wholeQueue, onclick: () => { wholeQueue = !wholeQueue; buildQueue(); $('[data-f=queue-all]')?.focus({ preventScroll: true }); } }, wholeQueue ? T`Show fewer` : T`Show all ${open.length}`),
      list.length > open.length && h('button.link', { type: 'button', onclick: () => { store.set('not-events', ''); buildQueue(); } }, T`Bring back ${list.length - open.length} hidden`))]);
}
const goQueue = () => { const at = $('#queue'); if (at.hidden) { toast(T`No post is waiting for a date.`); return; } at.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }); at.querySelector('a, button')?.focus({ preventScroll: true }); };

function buildHorizon() {
  const box = $('#horizon'), list = radar.horizon;
  box.hidden = !list.length;
  put(box, [h('header', null, h('h2', null, T`Horizon`, h('span', null, String(list.length))), h('p', null, T`Later than six months, or without an exact date yet. Not counted above.`)),
    h('ul', null, list.map((e) => h('li', null, h('button', { type: 'button', 'data-f': 'hz-' + e.key, onclick: () => openEvent(e) },
      h('small', null, e.from === null ? bidi(e.when_text) || T`No date yet` : `${range(e.from, e.to)}${parts(e.from).y === parts(today).y ? '' : ` ${parts(e.from).y}`}`),
      named('span.name', e)))))]);
}

/* ---------- source health ---------- */

// A source that answers but suddenly gives less than half is usually a page that changed its layout.
const hasDropped = (s) => s.before >= 4 && s.count < s.before / 2;
const statusOf = (s) => (s.status !== 'Failed' && s.status !== 'Blocked' && hasDropped(s) ? 'Dropped' : s.status);
const isSick = (s) => ['Failed', 'Blocked', 'Dropped'].includes(statusOf(s));
const shortSource = (s) => T(s.name.replace('Official: ', ''));
const sourceName = (name) => (name.startsWith('Official: ') ? T`Official: ${name.slice(10)}` : T(name));
// The run writes its notes in English. These are the phrases it uses.
const noteSays = (note) => (!RTL ? note : note.split('; ').map((part) => {
  const [, who, what] = part.match(/^(\S+?):? (did not answer|could not connect|answered with a waiting page|on Horizon)$/) || part.match(/^()(Refuses automated reading\.)/) || [];
  return !what ? bidi(part) : what === 'on Horizon' ? T`${who} on Horizon` : who ? `${bidi(who)} ${T(what)}` : T(what) + ' ' + bidi(part.slice(what.length + 1));
}).join(COMMA));
const statusMark = (s) => h('span.status.s-' + statusOf(s).toLowerCase(), null, T(statusOf(s)));
const byHealth = (a, b) => isSick(b) - isSick(a) || b.count - a.count;

// Seven days, from what the file can prove: the last run, the last good read, and days when a source brought new events.
function weekStrip(s) {
  const run = dayOf(radar.generated_at);
  const days = Array.from({ length: 7 }, (_, i) => run - 6 + i).map((day) => {
    const found = radar.events.filter((e) => dayOf(e.first_seen) === day && e.sources.some((x) => x.name === s.name)).length;
    if (day === run) return [isSick(s) ? '.bad' : s.status === 'Empty' ? '.void' : '.on', T`${shortDay(day)}: ${T(statusOf(s))}, ${plural(s.count, 'event')}`];
    if (found || (s.last_ok && dayOf(s.last_ok) === day)) return ['.on', T`${shortDay(day)}: read` + (found ? T`, ${found} new` : '')];
    return ['', T`${shortDay(day)}: no record`];
  });
  return h('span.strip7', { role: 'img', 'aria-label': days.map(([, say]) => say).join('. ') }, days.map(([cls, say]) => h('i' + cls, { title: say })));
}

function buildHealth() {
  const order = [...radar.sources].sort(byHealth), sick = order.filter(isSick).length;
  put($('#health'), [
    h('header', null, h('h2', null, sick ? T`${order.length - sick} of ${order.length} sources read` : T`All ${order.length} sources read`),
      h('p', null, T`Last run ${shortDay(dayOf(radar.generated_at))} at ${clock(radar.generated_at)}, Cairo time. Each strip is seven days: full is read, half is empty or failed, outline is no record.`),
      h('div.acts', null, h('button.btn', { type: 'button', onclick: openPanel }, T`Source details`), h('button.btn', { type: 'button', onclick: openKeys }, T`Keyboard shortcuts`))),
    h('ul', null, order.map((s) => h('li', null, h('div', null, h('span', null, bidi(sourceName(s.name))), h('small', null, plural(s.count, 'event') + (s.last_ok ? T`, last read ${shortDay(dayOf(s.last_ok))} ${clock(s.last_ok)}` : T`, never read`))), weekStrip(s), statusMark(s))))]);
}

/* ---------- the map's renderer, loaded only when a map is opened ---------- */

function flatBecause() {
  if (navigator.connection?.saveData) return T`data saver is on`;
  if (navigator.deviceMemory < 4 || navigator.hardwareConcurrency < 4) return T`this device needs its power for the list`;
  return '';
}

let stage = null, staging = null;
const withStage = () => (staging ||= import('./scene.js')
  .then(({ mountStage }) => mountStage({ flatOnly: Boolean(flatBecause()) || store.get('3d') === 'off', calm: calm.matches }))
  .then((s) => (stage = s)).catch(() => { staging = null; toast(T`The map drawing did not load. The ranked list is complete.`, 5000); }));

/* ---------- one event, in three sizes ---------- */

// A shape for each type of event, so a list can be scanned without reading. The name is there for a screen reader and on hover.
const TYPE_ICONS = { Flagship: 'flag', 'Career fair': 'fair', 'University conference': 'campus', 'Hackathon or youth summit': 'idea', 'Student activity': 'people', 'Education or career summit': 'campus', 'Language and culture': 'talk', 'Music and festival': 'music', 'Student-run medical': 'health', 'Medical or B2B': 'health', 'Tour, kids or private': 'tour' };
const typeMark = (e) => h('span.type', { title: T(e.category) }, icon('t-' + (TYPE_ICONS[e.category] || 'ticket')), h('span.sr', null, T(e.category)));

// Why an event is worth a pitch, in words. The sum behind the score is in its tooltip and low in the drawer.
const PLAIN = [[/attendance stated/, (e) => T`${e.footfall ? e.footfall.number.toLocaleString('en') : T`Many`} visitors stated`], [/university organizer/, () => T`run at a university`], [/students named/, () => T`students invited`], [/free entry/, () => T`free entry`], [/online only/, () => T`online only, no booth`]];
const plainWhy = (e) => [T(e.category), ...PLAIN.filter(([test]) => e.score_reasons.some((r) => test.test(r))).map(([, say]) => say(e))].join(' · ');

// The sum behind a score, as the run wrote it.
const sums = (e) => e.score_reasons.map((why) => {
  const [, kind, base] = why.match(/^(.+): starts at (.+)$/) || [], [, points, what] = why.match(/^([+-][\d.]+) (.+)$/) || [], [, crowd] = why.match(/([\d,]+\+) attendance stated$/) || [], [, cap] = why.match(/^capped at (\S+)/) || [];
  return !RTL ? why : kind ? T`${T(kind)}: starts at ${base}` : points ? `${iso(points)} ${crowd ? T`${iso(crowd)} attendance stated` : T(what)}` : cap ? T`capped at ${cap} for this type` : bidi(why);
});

const clashMark = (e) => clashes.has(e) && h('span.clash', { title: clashSays(e) }, icon('clash'), clashName(e));

// Files, calendar links and the pitch take the place as published. On screen it is `placeSays`.
function place(e) {
  return [e.venue, e.city && !(e.venue || '').includes(e.city) && e.city].filter(Boolean).join(', ') || NO_CITY;
}
const placeSays = (e) => (RTL ? [e.venue && bidi(e.venue), e.city && T(e.city)].filter(Boolean).join(COMMA) || T(NO_CITY) : place(e));
const plus = (n) => (RTL ? iso(`+${n}`) : `+${n}`);
// The city and the source always show. A long venue is what gets cut.
const whereLine = (e, ...more) => h('p.meta.where', null, typeMark(e), h('span', null, cityDot(e.zone), h('bdi', null, cityOf(e))), e.venue && e.venue !== e.city && h('span.venue', null, h('bdi', { lang: langOf(e.venue) }, e.venue)), more.filter(Boolean).map((x) => h('span', null, x)),
  h('span.src', { title: T`Found on ${e.sources.map((s) => bidi(sourceName(s.name))).join(COMMA)}` }, h('bdi', null, shortSource(e.sources[0])), e.sources.length > 1 && ' ' + plus(e.sources.length - 1)));

function dateBlock(e) {
  const p = parts(e.from), q = parts(e.to);
  return h('time.date', { datetime: isoDay(e.from) }, h('span', null, MONTHS[p.m]), h('b', null, String(p.d)), h('span', null, e.to > e.from ? T`to ${q.d + (q.m === p.m ? '' : ' ' + MONTHS[q.m])}` : DAYS[p.w]));
}

// What the date means for a pitch: a deadline while there is one, and how close the event is after that.
function deadlinePill(e) {
  if (!inTimeToPitch(e) || e.score < 6) return h('span.pill.quiet', null, until(e)[0].toUpperCase() + until(e).slice(1));
  return PICKS.due(e) ? h('span.pill.due', null, T`Pitch by ${shortDay(pitchBy(e))}`) : h('span.pill', null, T`Pitch by ${shortDay(pitchBy(e))}`);
}

// Three at most, the one that changes a decision first.
const pills = (e) => h('div.pills', null, [
  deadlinePill(e),
  clashes.has(e) && h('span.pill.hit', { title: clashSays(e) }, icon('clash'), clashName(e)),
  hasDraft(e) && h('span.pill', null, T`Draft`),
  e.changed && h('span.pill', null, T`New ${[...new Set(e.changed.what.map(([k]) => T(k)))].join(COMMA)}`),
  isNew(e) && h('span.pill', null, T`New`),
  e.is_last_seen && h('span.pill.quiet', { title: staleSays(e) }, T`Seen ${shortDay(dayOf(e.last_seen))}`),
  e.score >= 6 && h('span.pill.quiet', null, reach(e).length ? plural(reach(e).length, 'contact') : T`No contact`),
].filter(Boolean).slice(0, 3));
const staleSays = (e) => T`Its source did not answer. Last seen ${shortDay(dayOf(e.last_seen))}, listed until ${shortDay(dayOf(e.last_seen) + KEPT)} unless it is read again`;

const scoreRing = (e) => h('span.score.' + e.tier, { title: sums(e).join('\n') }, ring(e.score), h('span.sr', null, T`Score `), h('b', null, e.score.toFixed(1)));

// The sticker, for the lead flagship and for an open event. The other cards keep the ring.
const scoreBadge = (e) => (e.score < 8.5 && !e.is_flagship ? scoreRing(e) : h('span.score.stamp.' + e.tier, { title: sums(e).join('\n') }, h('span.sr', null, T`Score `), h('b', null, e.score.toFixed(1))));

// A tick for every day until the event. The strong one is the last day to pitch, and what follows it is too late.
function runway(e, most = 6) {
  const days = e.from - today, step = Math.min(282 / days, most), last = days - LEAD;
  const line = (from, to) => Array.from({ length: Math.max(to - from, 0) }, (_, i) => `M${n1((from + i) * step + 1)} 12V20`).join('') || 'M0 0';
  return svg('svg', { class: 'runway', viewBox: '0 0 284 20', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('path', { class: 'w-open', d: line(0, last) }), svg('path', { class: 'w-last', d: `M${n1(last * step + 1)} 2V20` }), svg('path', { class: 'w-late', d: line(last + 1, days) }), svg('path', { class: 'w-day', d: `M${n1(days * step + 1)} 2V20` }));
}

const quick = (e) => h('div.quick', null,
  isWeb(e.event_url) && h('a', { href: e.event_url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': T`Open the official page of ${e.title}`, title: T`Open the official page` }, icon('open')),
  h('button.q-pitch', { type: 'button', 'aria-label': T`Write a pitch for ${e.title}`, title: T`Write a pitch` + (hasDraft(e) ? T` (you have a draft)` : ''), onclick: () => openDock(e) }, icon('pen')),
  h('a', { href: googleCalendar(e), target: '_blank', rel: 'noopener noreferrer', 'aria-label': T`Add ${e.title} to Google Calendar`, title: T`Add to Google Calendar` }, icon('date')),
  h('button.q-save', { type: 'button', 'data-f': 'star-' + e.key, 'aria-pressed': stars().has(e.id), 'aria-label': T`Save ${e.title} to the shortlist in this browser`, title: T`Save in this browser`, onclick: (ev) => star(e, ev.currentTarget) }, icon('star')));

function copyLink(e) {
  navigator.clipboard.writeText(location.origin + urlFor(DEFAULTS, e.key)).then(() => toast(T`Link copied`), () => toast(T`Copy was blocked. Open the event to copy its address.`));
}

// The strongest flagship is the one large card. It carries its own deadline, reasons and buttons, so nothing has to be opened to act on it.
const art = (e) => h('div.art.' + e.tier, null, scape(e.city, Math.max(e.from - today, 0), LEAD));
const lead = (e, title, where) => [art(e), dateBlock(e), h('div.body', null, title, where, h('p.why', null, plainWhy(e))), scoreBadge(e),
  h('p.until', null, inTimeToPitch(e) ? [h('b', null, T`Pitch by ${longDay(pitchBy(e))}`), h('span', null, timeLeft(e))] : h('b', null, until(e))), inTimeToPitch(e) && runway(e, 282),
  h('div.acts', null, h('button.btn.main', { type: 'button', 'aria-label': T`Write a pitch for ${e.title}`, onclick: () => openDock(e) }, icon('pen'), hasDraft(e) ? T`Continue the pitch` : T`Write a pitch`), clashes.has(e) && h('span.hit', { title: clashSays(e) }, icon('clash'), clashName(e)), quick(e))];

// Size follows the score: one lead, the other flagships, high, medium, then low as single lines. Sorted by anything but score, all of them are rows.
function entry(e, shape = { flag: 'tall', low: 'slim' }[e.tier] || 'row', inAgenda) {
  const title = h('h3.name', { lang: langOf(e.title) }, named('button', e, { type: 'button', 'data-f': 'ev-' + e.key, title: e.title, onclick: () => openEvent(e) }));
  const where = whereLine(e, (inAgenda || shape === 'slim') && hours(e), e.more_dates.length > 0 && T`+${plural(e.more_dates.length, 'more date')}`);
  const card = (...kids) => h(`article.ev.${e.tier}.${shape}${hasEnded(e) ? '.ended' : ''}`, { 'data-k': e.key, 'data-open': e.key }, ...kids);
  if (shape === 'lead') return card(...lead(e, title, where));
  if (shape === 'slim') return card(dateBlock(e), h('div.body', null, title, where), h('span.soon', null, until(e)), h('b.num', null, h('span.sr', null, T`Score `), e.score.toFixed(1)), quick(e));
  if (shape === 'tall') return card(art(e), h('div.top', null, dateBlock(e), scoreRing(e)), h('div.body', null, title, where, e.from - LEAD >= today && runway(e), pills(e)), quick(e));
  return card(!inAgenda && e.score >= 8.5 && art(e), dateBlock(e), h('div.body', null, title, where, pills(e)), scoreRing(e), quick(e));
}

// Large cards lean towards the pointer, and their layers stand at different heights. At rest they are flat and have no layer of their own.
// A new aim makes the browser sort its layers again, so there are at most eight a second and a CSS transition glides between them.
if (matchMedia('(hover: hover)').matches) {
  let over = null, box = null, last = 0, point = null, timer = 0;
  const leave = () => { clearTimeout(timer); timer = 0; if (!over) return; const el = over; over = null; el.style.transform = ''; setTimeout(() => { if (el !== over) el.classList.remove('leaning'); }, 420); };
  const aim = () => {
    timer = 0; last = performance.now();
    if (!over) return;
    const much = over.matches('.lead') ? 5 : 7, x = (point[0] - box.left) / box.width - 0.5, y = 0.5 - (point[1] - box.top) / box.height;
    over.style.transform = `perspective(1100px) rotateX(${(y * much).toFixed(2)}deg) rotateY(${(x * much).toFixed(2)}deg)`;
  };
  document.addEventListener('pointermove', (ev) => {
    const el = (!calm.matches && ev.target.closest?.('.ev:is(.lead, .tall, .high)')) || null;
    if (el !== over) { leave(); over = el; if (el) { box = el.getBoundingClientRect(); el.classList.add('leaning'); } }
    point = [ev.clientX, ev.clientY];
    if (over) timer ||= setTimeout(aim, Math.max(125 - (performance.now() - last), 0));
  }, { passive: true });
  document.addEventListener('scroll', leave, { passive: true });
  document.documentElement.addEventListener('pointerleave', leave);
}

/* ---------- views ---------- */

function render() {
  const moved = render.view !== state.view, atTop = moved && scrollY < innerHeight; // read before anything changes
  const focus = document.activeElement?.dataset?.f;
  const shown = radar.events.filter((e) => matches(e)).sort(ORDER[state.sort]);
  const total = radar.events.length;
  const active = ['q', 'city', 'zone', 'cat', 'src', 'pri', 'flag', 'only', 'ids', 'when'].filter((k) => state[k]);

  const names = { q: T`“${state.q}”`, when: state.when && whenName(state.when), zone: state.zone && T(ZONES[state.zone][0]), city: T(state.city), cat: T(state.cat), src: sourceName(state.src), flag: T`Flagships`, pri: T`${T(state.pri)} priority`, ids: T`Shared shortlist`, only: ONLY[state.only] };
  const chips = active.map((k) => [k, names[k] || state[k]]);
  const drop = (k) => () => { set({ [k]: '' }); ($('#chips button') || $('#filters').elements.q).focus(); };
  $('#count').textContent = active.length ? T`${shown.length} of ${total} events` : plural(total, 'event');
  for (const id of ['csv', 'ics']) { $('#' + id).disabled = !shown.length; $('#' + id).setAttribute('aria-label', T`Download the ${plural(shown.length, 'event')} shown as ${id.toUpperCase()}`); $('#' + id).title = $('#' + id).getAttribute('aria-label'); }
  $('#sheet-show').textContent = T`Show ${plural(shown.length, 'event', true)}`;
  document.body.classList.toggle('filtered', active.length > 0);
  $('#chips').replaceChildren(...chips.map(([k, name]) => h('button.chip.c-' + k, { type: 'button', 'aria-label': T`Remove filter ${name}`, onclick: drop(k) }, h('bdi', null, name), icon('close'))));
  const saved = stars();
  const gone = [...saved].filter((id) => !radar.events.some((e) => e.id === id)).length;
  put($('#picks'), [
    state.only === 'star' && saved.size > 0 && h('button.link', { type: 'button', onclick: (ev) => copy(location.origin + urlFor({ ids: [...saved].join('.') }), ev.currentTarget) }, T`Copy shortlist link`),
    state.only === 'star' && gone > 0 && h('button.link', { type: 'button', title: T`They ended, or were canceled or removed`, onclick: () => { keepStars(radar.events.filter((e) => saved.has(e.id)).map((e) => e.id)); render(); } }, T`Forget ${gone} no longer listed`),
    state.ids && h('button.link', { type: 'button', onclick: () => { keepStars(new Set([...saved, ...shown.map((e) => e.id)])); buildFilters(); set({ ids: '', only: 'star' }); } }, T`Add these to my shortlist`)]);
  shownNow = shown;
  showKpis();
  showTiles();
  $('#clear').hidden = $('#sheet-clear').disabled = !active.length;
  const inSheet = active.filter((k) => !['q', 'city', 'zone', 'ids'].includes(k)).length;
  $('#more-filters b').textContent = inSheet || '';
  for (const b of document.querySelectorAll('#nav button')) b.setAttribute('aria-current', b.dataset.view === state.view || (b.dataset.view === 'more' && !TABS.includes(state.view)) ? 'page' : 'false');

  const view = $('#view');
  view.className = 'v-' + state.view;
  document.body.dataset.view = state.view;
  const draw = { cards: drawCards, map: drawMap, table: drawTable, clash: drawClashes, calendar: drawCalendar, leads: drawLeads }[state.view];
  const before = moved ? null : placesOnScreen(), at = $('#view [data-scroll]')?.scrollTop;
  view.replaceChildren(...(shown.length ? draw(shown) : [h('div.empty', null, h('b.mark', { 'aria-hidden': 'true' }, `0/${total}`),
    h('h2', null, T`Nothing matches `, chips.map(([, name], i) => [i ? ' + ' : '', h('bdi', null, name)])),
    h('p', null, state.only === 'star' && !saved.size ? T`Open an event and choose Shortlist to keep it here.` : T`Remove a filter above, or start over.`),
    h('button.btn.main', { type: 'button', onclick: clearFilters }, T`Show all ${total} events`))]));
  if (at && render.view === state.view && $('#view [data-scroll]')) $('#view [data-scroll]').scrollTop = at;
  markOpen();
  const rows = atTop ? [...document.querySelectorAll('#view tbody tr')].slice(40) : [];
  for (const row of rows) row.hidden = true;
  unfold([...document.querySelectorAll('#view :is(.ev, .leads > li)'), ...rows]);
  if (!calm.matches && document.body.classList.contains('ready')) {
    if (moved) view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE });
    else morph(before);
  }
  render.view = state.view;
  if (focus) document.querySelector(`[data-f="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

// Entries below the fold skip layout at first, so a view opens fast. They are laid out a few at a time
// while the page is idle, so scrolling down later costs nothing.
const idly = window.requestIdleCallback || ((f) => setTimeout(f, 60));
function unfold(entries) {
  if (!entries[0]?.isConnected) return;
  for (const el of entries.splice(0, 4)) { el.style.contentVisibility = 'visible'; el.hidden = false; }
  idly(() => unfold(entries));
}

const EASE = 'cubic-bezier(.2, .8, .2, 1)';
const onScreen = (box) => box.bottom > 0 && box.top < innerHeight;
function placesOnScreen() {
  const found = new Map();
  if (calm.matches) return found;
  for (const el of document.querySelectorAll('#view .ev')) { const box = el.getBoundingClientRect(); if (onScreen(box)) found.set(el.dataset.k, box); }
  return found;
}

// A filter moves what stays and fades in what is new, so the eye keeps its place.
function morph(before) {
  const now = [...document.querySelectorAll('#view .ev')].map((el) => [el, el.getBoundingClientRect()]).filter(([, box]) => onScreen(box)).slice(0, 48);
  now.forEach(([el, box], i) => {
    const was = before.get(el.dataset.k);
    if (was) {
      const x = was.left - box.left, y = was.top - box.top;
      if (x || y) el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 380, easing: EASE });
    } else el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: Math.min(i * 18, 220), easing: EASE, fill: 'backwards' });
  });
}

const clearFilters = () => set({ ...NO_FILTER, city: '', zone: '' });

function drawCards(list) {
  // By score, neighbours of the same weight share a grid. Any other order keeps one even grid, so its sequence reads.
  const due = (e) => (!inTimeToPitch(e) ? T`Under 14 days away, or online` : pitchBy(e) <= today + 6 ? T`Pitch this week` : T`Pitch by ${monthName(isoDay(pitchBy(e)))}`);
  const heading = { score: (e) => ({ flag: T`Flagships`, high: T`High priority`, medium: T`Medium priority`, low: T`Low priority` }[e.tier]),
    due, date: (e) => monthName(e.start), city: cityOf, title: () => T`A to Z` }[state.sort];
  const byScore = state.sort === 'score', talks = list.filter(isTalk), groups = new Map();
  // Two dozen TEDx events say the same thing over and over, so they share one block. A search, or a list of nothing else, shows them as they are.
  const apart = byScore && !state.q && !state.ids && talks.length > 4 && talks.length < list.length;
  for (const e of list) { const t = apart && isTalk(e) ? SEASON : heading(e); groups.set(t, [...(groups.get(t) || []), e]); }
  return [...groups].flatMap(([t, group]) => {
    const season = t === SEASON, tier = group[0].tier;
    // On a phone the events under 6.0 were two thirds of the page, so they wait behind their heading.
    const folds = season || (byScore && narrow.matches && tier === 'low' && groups.size > 1 && group.length > 6), open = !folds || unfolded.has(t);
    const shown = open ? group : group.slice(0, !season ? 0 : innerWidth > 1630 ? 4 : 3);
    // Advice shared by the whole group is said once, here. Each drawer still has its own.
    const advice = season ? T`${range(Math.min(...group.map((e) => e.from)), Math.max(...group.map((e) => e.to)))}. ${group.filter((e) => e.score >= 8.5).length} at universities score 8.5 or more. Each mark is one event.`
      : group.length > 1 && group.every((x) => x.action === group[0].action) && T(group[0].action);
    const fold = () => { if (!unfolded.delete(t)) unfolded.add(t); render(); };
    return [h('div.group' + (season ? '.talks' : ''), null, h('h2', null, t, h('span', null, String(group.length))), advice && h('p', null, advice),
      folds && h('button.btn', { type: 'button', 'data-f': 'fold-' + t, 'aria-expanded': open, onclick: fold }, open ? T`Show fewer` : season ? T`Show all ${group.length}` : T`Show`)),
    season && seasonLine(group), h('div.run.r-' + (byScore ? tier : 'even'), { hidden: !shown.length }, shown.map((e, i) => (byScore ? entry(e, e.is_flagship && !i ? 'lead' : undefined) : entry(e, 'row'))))];
  }).filter(Boolean);
}

const SEASON = T`TEDx season`, unfolded = new Set();
const isTalk = (e) => /^TEDx/i.test(e.title);
// The months ahead as one line, a mark for each event where it falls.
function seasonLine(group) {
  const from = Math.min(today, ...group.map((e) => e.from)), to = Math.max(...group.map((e) => e.to)) + 4, at = (day) => ((day - from) / (to - from)).toFixed(4), months = [];
  for (let p = parts(from), day = from; day < to; p = parts(day)) { months.push([day, MONTHS[p.m]]); day = Date.UTC(p.y, p.m + 1, 1) / 864e5; }
  // A month with no room left before the next one goes without its name.
  return h('div.season', { 'aria-hidden': 'true' }, months.map(([day, name], i) => h('span', { '--at': at(day) }, (months[i + 1]?.[0] ?? to) - day > 12 && name)), group.map((e) => h('i.' + e.tier, { '--at': at(e.from), title: T`${shortDay(e.from)}: ${e.title}` })));
}

/* ---------- map: a pin is as large as the best score there. A round one counts a city's events, a square one is a single event. ---------- */

const mapBox = { canvas: null, labels: new Map(), api: null, delta: false };
const TIERS = [['flag', RTL ? 'كبرى' : 'Flagship', { flag: '1', pri: '' }], ['high', T`High`, { flag: '', pri: 'High' }], ['medium', T`Medium`, { flag: '', pri: 'Medium' }], ['low', T`Low`, { flag: '', pri: 'Low' }]];

// How much of the map the ranked list covers. Beside an open event the list is narrower, or gone.
const covered = () => (innerWidth < 1024 ? 0 : !document.body.classList.contains('peek') ? 400 : innerWidth >= 1360 ? 316 : 0);

function placeLabels(list) {
  const beside = covered(), left = RTL ? 0 : beside, W = mapBox.canvas.clientWidth - (RTL ? beside : 0), H = mapBox.canvas.clientHeight;
  const shown = [];
  for (const { name, x, y } of list.sort((a, b) => mapBox.counts[b.name].rank - mapBox.counts[a.name].rank)) {
    const el = mapBox.labels.get(name);
    if (!el) continue;
    el.hidden = x < left - 6 || x > W - 20 || y < 10 || y > H - 20;
    if (!el.hidden) shown.push({ el, x, y, r: el.matches('.cluster') ? 0 : el.r ||= el.firstChild.offsetWidth / 2, name });
  }
  const open = shown.find((p) => !p.r);
  if (open) {
    // Close up, the other cities only stay where the open city's own pins leave room.
    for (const p of shown) if (p !== open && Math.hypot(p.x - open.x, p.y - open.y) < mapBox.reach + 30) p.el.hidden = true;
    shown.splice(0, shown.length, ...shown.filter((p) => !p.el.hidden));
  } else for (let turn = 0; turn < 60; turn++) {
    // Crowded pins step aside for the stronger one, so every count stays readable.
    for (let i = 1; i < shown.length; i++) for (let j = 0; j < i; j++) {
      const a = shown[j], b = shown[i], dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy) || 1, gap = a.r + b.r + 6 - far;
      if (gap > 0) { const ux = (dx / far) * gap, uy = (dy / far) * gap; b.x += ux * 0.92; b.y += uy * 0.92; a.x -= ux * 0.08; a.y -= uy * 0.08; }
    }
  }
  mapBox.pins = shown;
  // A name goes right of its pin, or left, wherever it covers no other pin and no stronger city's name.
  const taken = shown.map((p) => { const a = p.r, b = p.el.firstChild.offsetHeight / 2; return [p.x - a, p.y - b, p.x + a, p.y + b, p]; });
  for (const p of shown) {
    const { el, x, y, r } = p;
    el.style.transform = `translate(${(x - 22).toFixed(1)}px, ${(y - 22).toFixed(1)}px)`;
    if (!r) continue;
    el.wide ||= el.lastChild.offsetWidth;
    const free = ([x1, y1, x2, y2]) => x1 > left && x2 < W - 6 && !taken.some(([a, b, c, d, own]) => own !== p && x1 < c && x2 > a && y1 < d && y2 > b);
    const right = [x + r + 2, y - 10, x + r + 6 + el.wide, y + 10], back = [x - r - 6 - el.wide, y - 10, x - r - 2, y + 10];
    const shift = ([a, b, c, d], by) => [a, b + by, c, d + by], tries = [0, -10, 10, -22, 22].flatMap((by) => [[right, by, ''], [back, by, 'back']].map(([box, , name]) => [shift(box, by), name, by]));
    const up = [x - el.wide / 2 - 2, y - r - 25, x + el.wide / 2 + 2, y - r - 2];
    const [side, name, by = 0] = [...tries, [up, 'up']].find(([box]) => free(box)) || [];
    el.classList.toggle('bare', !side);
    el.classList.toggle('back', name === 'back');
    el.classList.toggle('up', name === 'up');
    el.style.setProperty('--dy', `${by}px`);
    if (side) taken.push([...side, p]);
  }
}

function drawMap(list) {
  const pool = radar.events.filter((e) => matches(e, true));
  const cities = new Map();
  for (const e of pool) if (e.city) cities.set(e.city, [...(cities.get(e.city) || []), e]);
  const rows = [...cities].map(([name, ev]) => ({ name, ev: ev.sort(ORDER.score), n: ev.length, tier: ev[0].tier, rank: ev[0].score * 100 + ev.length, dim: Boolean((state.city && state.city !== name) || (state.zone && state.zone !== ev[0].zone)) }));
  mapBox.counts = Object.fromEntries(rows.map((r) => [r.name, r]));
  const open = state.city && mapBox.counts[state.city];
  const pick = (r) => (r.n === 1 ? openEvent(r.ev[0]) : set({ city: state.city === r.name ? '' : r.name, zone: '' }));
  // Touch areas of close pins overlap, so a press goes to the pin it is nearest to.
  const nearest = (ev, r) => {
    if (!ev.detail) return r;
    const box = mapBox.canvas.getBoundingClientRect(), away = (p) => Math.hypot(ev.clientX - box.left - p.x, ev.clientY - box.top - p.y) - p.r;
    const best = mapBox.pins.filter((p) => p.r).sort((a, b) => away(a) - away(b))[0];
    return ev.target.closest('span') || !best ? r : mapBox.counts[best.name];
  };
  // Pointing at a row lights its pin, and pointing at a pin lights its rows.
  const rowOf = new Map(), spotOf = new Map();
  const light = (e, on) => (spotOf.get(e) || mapBox.labels.get(e.city))?.classList.toggle('lit', on);
  const lightRows = (events, on) => { for (const e of events) rowOf.get(e)?.classList.toggle('lit', on); };
  const pointing = (on) => ({ onpointerenter: () => on(true), onpointerleave: () => on(false), onfocus: () => on(true), onblur: () => on(false) });
  mapBox.labels = new Map();
  const pins = rows.filter((r) => r !== open).map((r) => h(`button.pin.${r.tier}${r.n === 1 ? '.one' : ''}${r.dim ? '.dim' : ''}`, {
    type: 'button', hidden: true, '--s': `${Math.round((24 + (r.ev[0].score / 10) ** 2 * (r.n > 1 ? 26 : 16)) * (innerWidth < 768 ? 0.84 : 1))}px`, 'data-f': 'pin-' + r.name, 'data-city': r.name,
    'aria-label': r.n === 1 ? T`${r.ev[0].title}, ${T(r.name)}, score ${r.ev[0].score.toFixed(1)}` : T`${T(r.name)}, ${plural(r.n, 'event')}, best score ${r.ev[0].score.toFixed(1)}`, onclick: (ev) => pick(nearest(ev, r)), ...pointing((on) => lightRows(r.ev, on)),
  }, h('b', null, r.n === 1 ? r.ev[0].score.toFixed(1) : String(r.n)), h('span', null, T(r.name), r.n > 1 && h('small', null, T` best ${r.ev[0].score.toFixed(1)}`))));
  rows.filter((r) => r !== open).forEach((r, i) => mapBox.labels.set(r.name, pins[i]));
  mapBox.canvas ||= h('canvas', { 'aria-hidden': 'true' });
  let more = 0;
  if (open) {
    // Event pins open like a sunflower head around the city, strongest in the middle, as many as fit.
    const wide = innerWidth >= 1024, room = Math.min(innerWidth - covered() - (document.body.classList.contains('peek') ? 500 : 0) - (wide ? 80 : 0), wide ? innerHeight - 330 : Math.min(innerHeight * 0.6, innerWidth * 1.05)) / 2 - 24;
    const fit = open.ev.slice(0, Math.floor((room / 25.5) ** 2));
    more = open.n - fit.length;
    mapBox.reach = 25.5 * Math.sqrt(fit.length) + 22;
    const cluster = h('div.cluster', { hidden: true }, fit.map((e, i) => {
      const r = i && 25.5 * Math.sqrt(i + 0.3), a = i * 2.39996;
      const b = h('button.spot.' + e.tier, { type: 'button', 'data-f': 'ev-' + e.key, 'data-open': e.key, 'aria-label': T`${e.title}, score ${e.score.toFixed(1)}`, onclick: () => openEvent(e), ...pointing((on) => lightRows([e], on)) }, h('b', null, e.score.toFixed(1)), named('span.tip', e));
      b.style.position = 'absolute'; b.style.transform = `translate(${(Math.cos(a) * r).toFixed(1)}px, ${(Math.sin(a) * r).toFixed(1)}px)`;
      spotOf.set(e, b);
      return b;
    }));
    pins.push(cluster);
    mapBox.labels.set(open.name, cluster);
  }
  const aim = () => mapBox.api?.focus(state.city, mapBox.delta || state.zone === 'delta');
  const shownCities = Object.fromEntries(rows.map((r) => [r.name, { n: r.n, tier: r.tier, dim: r.dim }]));
  const mount = () => {
    if (!stage || !mapBox.canvas.isConnected) return;
    if (!mapBox.canvas.view) mapBox.api = stage.add(mapBox.canvas, 'map', { cities: shownCities, focus: state.city, delta: mapBox.delta, onPlace: placeLabels, pad: () => (innerWidth < 1024 ? [26, 10, 16, 10] : RTL ? [30, covered() + 10, 84, 30] : [30, 30, 84, covered() + 10]) });
    else mapBox.api.cities(shownCities);
    aim();
  };
  if (stage) queueMicrotask(mount); else withStage().then(mount);
  const zoom = (on, label) => h('label', null, h('input', { type: 'radio', name: 'zoom', checked: mapBox.delta === on && !state.city, onchange: () => { mapBox.delta = on; if (state.city) set({ city: '' }); else aim(); } }), h('span', null, label));
  const tierPool = radar.events.filter(inPlace);
  const tierCount = { flag: (e) => e.is_flagship, high: (e) => e.priority === 'High', medium: (e) => e.priority === 'Medium', low: (e) => e.priority === 'Low' };
  const tierOn = { flag: state.flag === '1', high: state.pri === 'High', medium: state.pri === 'Medium', low: state.pri === 'Low' };
  const online = list.filter((e) => e.is_online).length, unplaced = list.filter((e) => !e.city && !e.is_online).length;
  const notes = [more > 0 && T`The map shows the ${open.n - more} strongest.`, (unplaced || online) && T`Not on the map: ${[unplaced && T`${unplaced} without a city`, online && T`${online} online`].filter(Boolean).join(COMMA)}.`].filter(Boolean).join(' ');
  const here = (state.city || state.zone) && placeName(), top = [...rows].sort((a, b) => b.rank - a.rank).slice(0, 5);
  const clearPlace = () => { set({ city: '', zone: '' }); $('.map [name=zoom]')?.focus(); };
  const ranked = list.map((e) => {
    const row = h('button.' + e.tier, { type: 'button', 'data-f': 'rank-' + e.key, 'data-open': e.key, onclick: () => openEvent(e), ...pointing((on) => light(e, on)) },
      h('b.num', null, e.score.toFixed(1)), h('span', null, named('span.name', e), h('span.meta', null, `${range(e.from, e.to)} · ${cityOf(e)}${PICKS.due(e) ? T` · pitch by ${shortDay(pitchBy(e))}` : ''}`)));
    rowOf.set(e, row);
    return h('li', null, row);
  });
  return [h('div.map', null,
    h('p.sr', null, T`Map of Egypt: ${plural(list.length, 'event')} in ${plural(rows.filter((r) => !r.dim).length, 'place', true)}. Best scores: ${top.map((r) => T`${T(r.name)} ${r.ev[0].score.toFixed(1)}, ${plural(r.n, 'event')}`).join('; ')}. ${notes} The ranked list holds every event.`),
    h('div.room', null, mapBox.canvas, h('div.pins', null, pins)),
    h('div.map-bar', null,
      here && h('button.chip', { type: 'button', 'data-f': 'map-clear', 'aria-label': T`Clear ${here}, show all Egypt`, onclick: clearPlace }, h('bdi', null, here), icon('close')),
      h('div.tiers', { role: 'group', 'aria-label': T`Priority` }, TIERS.map(([id, label, change]) => h('button.' + id, { type: 'button', 'data-f': 'tier-' + id, 'aria-pressed': tierOn[id], onclick: () => set(tierOn[id] ? { flag: '', pri: '' } : change) }, label, h('b', null, String(tierPool.filter(tierCount[id]).length))))),
      h('fieldset.seg', null, h('legend.sr', null, T`Map area`), zoom(false, T`All Egypt`), zoom(true, T`Cairo and Delta`))),
    h('section.rank', { 'aria-label': T`Ranked events` },
      h('header', null, h('div', null, h('h2', null, here || T`Ranked`, h('span', null, String(list.length)))), h('p.meta', null, notes)),
      h('ol', { 'data-scroll': true, tabindex: '-1' }, ranked)))];
}

/* ---------- table ---------- */

const meter = (e) => h('span.meter.' + e.tier, null, h('b', null, e.score.toFixed(1)), svg('svg', { viewBox: '0 0 42 12', 'aria-hidden': 'true' },
  svg('path', { class: 'r-track', d: Array.from({ length: 10 }, (_, i) => `M${2 + i * 4.2} 2V10`).join('') }), svg('path', { class: 'r-value', d: Array.from({ length: Math.round(e.score) }, (_, i) => `M${2 + i * 4.2} 2V10`).join('') || 'M0 0' })));

function drawTable(list) {
  const sorter = (key, label) => h('th.c-' + key, { scope: 'col', 'aria-sort': state.sort === key ? (key === 'score' ? 'descending' : 'ascending') : null },
    h('button', { type: 'button', 'data-f': 'sort-' + key, onclick: () => set({ sort: key }) }, label));
  const by = (e) => (e.score >= 6 && inTimeToPitch(e) ? shortDay(pitchBy(e)) : '');
  return [h('table', null,
    h('thead', null, h('tr', null, sorter('score', T`Score`), sorter('title', T`Event`), sorter('date', T`Date`), sorter('due', T`Pitch by`), sorter('city', T`City`),
      h('th.c-type', { scope: 'col' }, T`Type`), h('th.c-src', { scope: 'col' }, T`Source`), h('th.c-act', { scope: 'col' }, h('span.sr', null, T`Actions`)))),
    h('tbody', null, list.map((e) => h('tr.' + e.tier, { 'data-open': e.key },
      h('td.c-score', null, meter(e)),
      h('td.c-title', null, h('div.line', null, named('button', e, { type: 'button', 'data-f': 'ev-' + e.key, title: e.title, onclick: () => openEvent(e) }), clashMark(e)),
        h('span.sub', null, cityDot(e.zone), `${longDay(e.from)} · ${cityOf(e)}`, by(e) && h('span' + (PICKS.due(e) ? '.due' : ''), null, T` · pitch by ${by(e)}`))),
      h('td.c-date', null, h('b', null, range(e.from, e.to)), h('small', null, hours(e))),
      h('td.c-due' + (PICKS.due(e) ? '.due' : ''), null, by(e) || h('span', { title: T`Under 6.0, online, or less than 14 days away` }, '–')),
      h('td.c-city', null, cityDot(e.zone), e.city ? T(e.city) : T`Not stated`),
      h('td.c-type', null, T(e.category)),
      h('td.c-src', null, out(e.event_url, host(e.event_url))),
      h('td.c-act', null, quick(e))))))];
}

/* ---------- conflicts: a lane per week ---------- */

function drawClashes(list) {
  const strong = list.filter((e) => e.score >= 6);
  const pool = new Set(strong);
  for (const e of strong) for (const other of clashes.get(e) || []) pool.add(other);
  const weeks = new Map();
  for (const e of pool) {
    for (let w = weekOf(e.from); w <= e.to; w += 7) weeks.set(w, [...(weeks.get(w) || []), e]);
  }
  const lanes = [...weeks].sort((a, b) => a[0] - b[0]).filter(([, ev]) => !onlyClashes || ev.some((e) => clashes.has(e)));
  const unplaced = strong.filter((e) => !e.city && !e.is_online);
  const met = new Map([...pool].flatMap((e) => (clashes.get(e) || []).map((o) => [[e.key, o.key].sort().join(), severity(e, o)])));
  const levels = [2, 1, 0].map((level) => [level, [...met.values()].filter((x) => x === level).length]).filter(([, n]) => n);
  const means = [T`neither event is High`, T`one event is High`, T`both events are High`];

  return [
    h('div.lead-line.clashes', null,
      h('p', null, h('b', null, String(met.size)), T`${plural(met.size, 'clash').replace(/^\d+ /, '')}: same city, same day, both scoring 6.0 or more`),
      h('ul.levels', null, levels.map(([level, n]) => h('li.sev-' + level, null, h('b', null, T`${n} ${SEVERITY[level].toLowerCase()}`), means[level]))),
      h('label.check', null, h('input', { type: 'checkbox', 'data-f': 'weeks', checked: onlyClashes, onchange: (ev) => { onlyClashes = ev.target.checked; render(); } }), h('span', null, T`Only weeks with a clash`))),
    unplaced.length > 0 && h('p.note', null, T`Not checked, because no city is stated: `, unplaced.map((e, i) => [i ? COMMA : '', named('button.link', e, { type: 'button', onclick: () => openEvent(e) })])),
    !lanes.length && h('p.empty', null, T`No clash in this selection.`),
    lanes.length > 0 && h('div.lane.scale', { 'aria-hidden': 'true' }, h('span'), h('div.days', null, DAYS.map((d) => h('span', null, d)))),
    lanes.map(([w, ev]) => {
      const hits = ev.filter((e) => clashes.has(e)).length;
      return h('section.lane', null,
        h('h2', null, range(w, w + 6), h('small', null, hits ? T`${hits} in a clash` : T`No clash`)),
        h('div.days', null,
          today >= w && today < w + 7 && h('i.now-line', { '--at': (today - w + 0.5) / 7, 'data-say': T`Today` }),
          ev.sort((a, b) => a.from - b.from || (a.city || '').localeCompare(b.city || '') || b.score - a.score).map((e) => {
            const from = Math.max(e.from, w), to = Math.min(e.to, w + 6), others = clashes.get(e)?.length;
            return h('button.block' + (others ? '.hit.sev-' + worst(e) : ''), {
              type: 'button', 'data-f': `ev-${e.key}-${w}`, 'data-open': e.key, '--from': from - w + 1, '--len': to - from + 1, onclick: () => openEvent(e),
            }, h('small', null, cityDot(e.zone), h('span.day-range', null, range(e.from, e.to) + COMMA), cityOf(e), h('b', null, e.score.toFixed(1))), named('span.name', e), others && h('span.clash', null, icon('clash'), h('span', { dir: 'auto' }, h('b', null, `${clashName(e)}. `), clashSays(e))));
          })));
    }),
  ].flat().filter(Boolean);
}

/* ---------- calendar: day, week, month ---------- */

// A phone opens on the week, where every event can be read. The month is there to choose a day from.
const narrow = matchMedia('(max-width: 767.98px)');
const usualSpan = () => (narrow.matches ? 'week' : 'month');
const setSpan = (id) => set({ cal: id === usualSpan() ? '' : id });
narrow.addEventListener('change', () => radar && state.view === 'calendar' && render());
let calLow = false; // events under 6.0 are two thirds of the list, so the calendar starts without them
const SPANS = { day: [T`Day`, 'D'], week: [T`Week`, 'W'], month: [T`Month`, 'M'] };

const slot = (e, day, note) => h('button.slot.' + e.tier, { type: 'button', 'data-f': `cal-${e.key}-${day}`, 'data-open': e.key, dir: !RTL && 'auto', lang: langOf(e.title), title: clashSays(e) || null, onclick: () => openEvent(e) }, h('span.t', { dir: RTL && 'auto' }, e.title), (note || clashes.has(e)) && h('small', { dir: RTL ? 'rtl' : 'ltr', lang: LANG }, clashes.has(e) && h('span.clash', null, icon('clash'), T`Clash`), note));
const dayNote = (e, day) => (e.to > e.from ? T`Day ${day - e.from + 1} of ${e.to - e.from + 1}` : hours(e));
const byHour = (a, b) => (hours(a) || '99').localeCompare(hours(b) || '99') || b.score - a.score;
const cairoHour = () => { const [hr, min] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(new Date()).split(':'); return [`${hr}:${min}`, +hr + min / 60]; };

function drawCalendar(list) {
  const span = SPANS[state.cal] ? state.cal : usualSpan();
  const strong = list.filter((e) => e.score >= 6), low = strong.length ? list.length - strong.length : 0;
  if (low && !calLow) list = strong;
  const none = low && !calLow ? T`Nothing here scores 6.0 or more. Switch on “Under 6.0” to see the rest.` : T`Nothing listed in this selection.`;
  const on = (day) => list.filter((e) => onDay(e, day)).sort(ORDER.score);
  const min = Math.min(today, ...list.map((e) => e.from)), max = Math.max(...list.map((e) => e.to));
  const monthOf = (day) => { const p = parts(day); return [Date.UTC(p.y, p.m, 1) / 864e5, new Date(Date.UTC(p.y, p.m + 1, 0)).getUTCDate()]; };
  const firstIn = (from, to) => { for (let d = Math.max(from, min); d <= to; d++) if (on(d).length) return d; return Math.max(from, min); };
  if (drawCalendar.when !== state.when) {
    drawCalendar.when = state.when;
    if (state.when.length === 10) calDay = dayOf(state.when); else if (state.when.length === 7) calDay = firstIn(dayOf(state.when + '-01'), dayOf(state.when + '-01') + 30);
  }
  if (calDay === undefined || calDay < min - 31 || calDay > max + 31) calDay = firstIn(today, max);
  const [first, length] = monthOf(calDay), week = weekOf(calDay);
  const go = (day) => { calDay = day; if (state.when) { drawCalendar.when = ''; set({ when: '' }); } else render(); };
  const step = (by) => () => {
    if (span === 'day') return go(calDay + by);
    if (span === 'week') return go(week + by * 7 < today && week + by * 7 + 6 >= today ? today : week + by * 7);
    const [f, n] = monthOf(by > 0 ? first + length : first - 1);
    return go(today >= f && today < f + n ? today : firstIn(f, f + n - 1));
  };
  const from = span === 'day' ? calDay : span === 'week' ? week : first, to = span === 'day' ? calDay : span === 'week' ? week + 6 : first + length - 1;
  const title = span === 'day' ? `${longDay(calDay)} ${parts(calDay).y}` : span === 'week' ? `${range(week, week + 6)} ${parts(week + 6).y}` : monthName(isoDay(first));
  const body = { month: calMonth, week: calWeek, day: calHours }[span];
  return [
    h('div.cal-head', null, h('h2', { 'aria-live': 'polite' }, title),
      low > 0 && h('label.check', null, h('input', { type: 'checkbox', 'data-f': 'cal-low', checked: calLow, onchange: (ev) => { calLow = ev.target.checked; render(); } }), h('span', null, T`Under 6.0 (${low})`)),
      h('button.btn', { type: 'button', 'data-f': 'today', disabled: today >= from && today <= to, onclick: () => go(today) }, T`Today`),
      h('button.btn', { type: 'button', 'data-f': 'prev', 'aria-label': T('Previous ' + span), disabled: from <= min, onclick: step(-1) }, icon('prev')),
      h('button.btn', { type: 'button', 'data-f': 'next', 'aria-label': T('Next ' + span), disabled: to >= max, onclick: step(1) }, icon('next')),
      h('fieldset.seg', null, h('legend.sr', null, T`Calendar span`), Object.entries(SPANS).map(([id, [label, key]]) => h('label', null, h('input', { type: 'radio', name: 'span', value: id, 'data-f': 'span-' + id, checked: id === span, onchange: () => setSpan(id) }), h('span', null, label, h('kbd', { 'aria-hidden': 'true' }, key)))))),
    body({ on, first, length, week, go, none })];
}

function calMonth({ on, first, length, go, none }) {
  const agenda = on(calDay);
  return h('div.cal.with-list', null,
    h('div.grid', null, DAYS.map((d) => h('span.dow', { 'aria-hidden': 'true' }, d)),
      Array.from({ length }, (_, i) => {
        const day = first + i, ev = on(day), room = ev.length === 3 ? 3 : 2;
        return h('div.cell' + (day === today ? '.today' : '') + (ev.length ? '' : '.none'), { '--col': i === 0 ? parts(day).w + 1 : null, '--heat': Math.min(ev.reduce((n, e) => n + (e.score / 10) ** 2, 0) / 2.4, 1).toFixed(2) },
          h('button.pick', { type: 'button', 'data-f': 'day-' + day, 'aria-pressed': day === calDay, 'aria-label': longDay(day) + COMMA + plural(ev.length, 'event'), onclick: () => { if (narrow.matches) { calDay = day; setSpan('day'); return; } go(day); if (!$('.cal .agenda').offsetParent || $('.cal .agenda').getBoundingClientRect().top > innerHeight - 120) $('.cal .agenda').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); } },
            h('b', null, String(i + 1)), day === today && h('span', null, T`Today`), h('span.tx', { 'aria-hidden': 'true' }, ev.slice(0, 8).map((e) => h('i.' + e.tier)))),
          ev.slice(0, room).map((e) => slot(e, day, e.to > e.from && dayNote(e, day))),
          ev.length > room && h('button.slot.more', { type: 'button', onclick: () => { calDay = day; set({ cal: 'day' }); } }, T`${ev.length - room} more`));
      })),
    !narrow.matches && h('section.agenda', { 'aria-live': 'polite' }, h('h3', null, longDay(calDay)), agenda.length ? agenda.map((e) => entry(e, e.tier === 'low' ? 'slim' : 'row', true)) : h('p.meta', null, none)));
}

function calWeek({ on, week }) {
  const [say, hour] = cairoHour();
  return h('div.week-grid', null, Array.from({ length: 7 }, (_, i) => {
    const day = week + i, p = parts(day), ev = on(day).sort(byHour);
    const past = day === today ? ev.filter((e) => e.has_time && e.from === day && +clock(e.start).slice(0, 2) + clock(e.start).slice(3) / 60 <= hour).length : -1;
    const nodes = ev.map((e) => slot(e, day, dayNote(e, day) || T`Time not stated`));
    if (past >= 0) nodes.splice(past, 0, h('p.clock-line', null, T`Now ${say}`));
    return h('section' + (day === today ? '.today' : '') + (p.w === 6 || p.w === 0 ? '.off' : '') + (ev.length ? '' : '.none'), null,
      h('h3', null, h('button', { type: 'button', 'aria-label': longDay(day) + COMMA + plural(ev.length, 'event') + T`, open the day`, onclick: () => { calDay = day; set({ cal: 'day' }); } }, h('b', null, String(p.d)), DAYS[p.w])), nodes);
  }));
}

function calHours({ on, none }) {
  const ev = on(calDay), timed = ev.filter((e) => e.has_time && e.from === calDay).sort(byHour), rest = ev.filter((e) => !timed.includes(e));
  if (!ev.length) return h('div.empty', null, h('h2', null, T`Free day`), h('p', null, none));
  const at = (iso) => +iso.slice(11, 13) + iso.slice(14, 16) / 60;
  const ends = (e) => (e.end && clock(e.end) && e.to === e.from && at(e.end) > at(e.start) ? at(e.end) : null);
  const lanes = [];
  const spots = timed.map((e) => {
    const top = at(e.start), stop = Math.max(ends(e) ?? 0, top + 1.3);
    let lane = lanes.findIndex((free) => free <= top);
    if (lane < 0) lane = lanes.push(0) - 1;
    lanes[lane] = stop;
    return { e, top, lane, tall: Math.max((ends(e) ?? top + 1) - top, 0.9) };
  });
  const loose = rest.length > 0 && h('div.untimed', null, h('p', null, timed.length ? T`All day, or no time stated` : T`No time stated`), rest.map((e) => slot(e, calDay, [dayNote(e, calDay), T(e.city || '')].filter(Boolean).join(COMMA))));
  if (lanes.length * 170 > $('#view').clientWidth - 62 - 2 * 16) return h('div.day-view', null, loose, h('div.agenda', null, timed.map((e) => entry(e, e.tier === 'low' ? 'slim' : 'row', true))));
  const from = Math.floor(Math.min(...spots.map((s) => s.top))), to = Math.min(24, Math.ceil(Math.max(...spots.map((s) => s.top + s.tall))) + 1);
  const [say, hour] = cairoHour();
  return h('div.day-view', null, loose, timed.length > 0 && h('div.hours', null,
    h('ol', { 'aria-hidden': 'true' }, Array.from({ length: to - from }, (_, i) => h('li', null, `${String(from + i).padStart(2, '0')}:00`))),
    h('div', null, calDay === today && hour >= from && hour <= to && h('p.clock-line', { '--top': hour - from }, say),
      spots.map(({ e, top, lane, tall }) => { const b = slot(e, calDay, `${hours(e)}${clock(e.end) ? '' : T`, end not stated`} · ${placeSays(e)}`); b.classList.toggle('open', !clock(e.end)); for (const [k, v] of [['top', top - from], ['lane', lane / lanes.length], ['wide', 1 / lanes.length], ['tall', tall]]) b.style.setProperty('--' + k, v); return b; }))));
}

/* ---------- leads ---------- */

// One organizer written two ways ("EDU GATE", "Edugate") is one row.
const sameName = (name) => fold(name).replace(/[^\p{L}\p{N}]+/gu, '');
function leadRows(list) {
  const rows = new Map();
  for (const e of list) {
    const name = e.organizer.name || e.title, key = sameName(name) || name;
    const row = rows.get(key) || { name, known: Boolean(e.organizer.name), events: [], contacts: new Map() };
    row.events.push(e);
    for (const c of e.organizer.contacts) row.contacts.set(c.value, c);
    rows.set(key, row);
  }
  for (const r of rows.values()) { r.contacts = [...r.contacts.values()]; r.best = Math.max(...r.events.map((e) => e.score)); }
  return [...rows.values()].sort((a, b) => b.best - a.best || b.contacts.length - a.contacts.length);
}

function searches(name) {
  const q = encodeURIComponent(`"${name}"`);
  return [
    out(`https://www.google.com/search?q=${q}+Egypt+contact`, 'Google'),
    out(`https://www.facebook.com/search/pages/?q=${encodeURIComponent(name)}`, T`Facebook`),
    out(`https://www.google.com/search?q=site%3Ainstagram.com+${q}`, T`Instagram`),
  ];
}

function drawLeads(list) {
  const rows = leadRows(list);
  const withContact = rows.filter((r) => r.contacts.some(reaches)).length;
  const find = list.filter((e) => e.priority === 'High' && !hasEnded(e) && !reach(e).length).sort(ORDER.due);
  return [
    find.length > 0 && h('section.find-first', { 'aria-label': T`High priority without a contact` },
      h('h2', null, T`High priority, no contact yet`, h('span', null, String(find.length))), h('p.meta', null, T`Find these first. The nearest pitch deadline is on top.`),
      h('ol', null, find.map((e) => h('li', null, h('b.num.' + e.tier, null, e.score.toFixed(1)), named('button.name', e, { type: 'button', 'data-f': 'find-' + e.key, 'data-open': e.key, onclick: () => openEvent(e) }),
        h('span.meta' + (inTimeToPitch(e) ? '' : '.late'), null, inTimeToPitch(e) ? T`pitch by ${shortDay(pitchBy(e))}` + COMMA + timeLeft(e) : T`overdue, ${until(e)}`), h('span.searches', null, searches(e.organizer.name || e.title)))))),
    h('div.lead-line', null,
      h('p', null, h('b', null, T`${withContact} of ${rows.length}`), T` organizers have an email, WhatsApp, Facebook or Instagram published on their own or the event page. For the rest, use the searches.`),
      h('button.btn', { type: 'button', onclick: () => exportLeads(rows) }, T`Export leads CSV`)),
    h('ul.leads', null, rows.map((r) => {
      const first = r.events.reduce((m, e) => (e.score > m.score ? e : m));
      // Contacts read from one page share one line that names the page.
      const pages = Map.groupBy ? [...Map.groupBy(r.contacts, (c) => (isWeb(c.found_at) ? c.found_at : ''))] : r.contacts.map((c) => [c.found_at, [c]]);
      return h('li', null,
        h('span.score.' + first.tier, null, ring(r.best), h('span.sr', null, T`Best score `), h('b', null, r.best.toFixed(1))),
        h('div', null,
          h('h3', { dir: 'auto', lang: langOf(r.name) }, r.known ? r.name : soft(r.name), !r.known && h('small', null, T`Organizer not stated`)),
          h('ul.lead-events', null, r.events.slice(0, 3).map((e) => h('li', null, h('button', { type: 'button', 'data-f': `lead-${e.key}`, 'data-open': e.key, onclick: () => openEvent(e) }, h('b', null, range(e.from, e.to)), h('bdi', { lang: langOf(e.title) }, e.title)))), r.events.length > 3 && h('li.meta', null, T`and ${r.events.length - 3} more`))),
        h('div.contacts', null,
          pages.map(([page, list]) => h('p', null, list.map((c) => contactLink(c)), isWeb(page) && h('small', null, T`from `, out(page, host(page))))),
          !r.contacts.length && h('p.meta', null, T`No contact stated`),
          h('p.searches', null, h('small', null, T`Search`), searches(r.name))),
        h('button.btn', { type: 'button', onclick: () => openDock(first) }, icon('pen'), T`Pitch`));
    })),
  ].filter(Boolean);
}

// A spreadsheet runs text that starts like a formula. A leading quote stops that, as in the file the run writes.
const noFormula = (text) => (/^\s*[=+\-@]/.test(text) ? "'" + text : text);
const csvCell = (v) => { const safe = noFormula(String(v ?? '')); return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
const csvFile = (name, lines) => download(name, 'text/csv;charset=utf-8', '\ufeff' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n');

function exportLeads(rows) {
  const lines = [['organizer', 'organizer_stated', 'best_score', 'events', 'contact_type', 'contact', 'found_at']];
  for (const r of rows) for (const c of r.contacts.length ? r.contacts : [{}]) lines.push([r.name, r.known ? 'yes' : 'no', r.best, r.events.map((e) => e.title).join(' | '), c.type, c.value, c.found_at]);
  csvFile('radar-leads.csv', lines);
  toast(T`Exported ${plural(rows.length, 'organizer')}`);
}

// The same columns as events.csv, for the events on screen.
const yes = (b) => (b ? 'True' : 'False');
const COLUMNS = {
  score: (e) => e.score.toFixed(1), priority: (e) => e.priority, title: (e) => e.published, category: (e) => e.category, start: (e) => e.start, end: (e) => e.end, more_dates: (e) => e.more_dates.join(', '),
  city: (e) => e.city, venue: (e) => e.venue, is_online: (e) => yes(e.is_online), organizer: (e) => e.organizer.name, price_text: (e) => e.price_text, footfall: (e) => e.footfall?.number, event_url: (e) => e.event_url,
  registration_url: (e) => e.registration_url, sources: (e) => e.sources.map((x) => x.name).join(', '), proof: (e) => e.proof.kind, is_last_seen: (e) => yes(e.is_last_seen), contacts: (e) => e.organizer.contacts.map((c) => c.value).join(', '),
  action: (e) => e.action, first_seen: (e) => e.first_seen, last_seen: (e) => e.last_seen, id: (e) => e.id,
};
function exportCsv() {
  csvFile('radar-events.csv', [Object.keys(COLUMNS), ...shownNow.map((e) => Object.values(COLUMNS).map((read) => read(e)))]);
  toast(T`Exported ${plural(shownNow.length, 'event')}`);
}
function exportIcs() {
  download('radar-events.ics', 'text/calendar;charset=utf-8', ics(shownNow));
  toast(T`Exported ${plural(shownNow.length, 'event')}. Open the file to add them to a calendar.`);
}

/* ---------- event drawer ---------- */

// Closing the drawer goes one step back, and the browser finishes that a moment later.
// Whatever is tapped in between waits, or that step would undo it or leave the page.
let leaving = false;
function afterLeaving(run) {
  if (leaving) addEventListener('popstate', run, { once: true });
  return leaving;
}

function openEvent(e) {
  if (afterLeaving(() => openEvent(e))) return;
  $('#palette').close();
  if (!$('#drawer').open) opener = document.activeElement?.dataset?.f;
  // Moving between events inside the drawer keeps one history step, so closing it always closes it.
  history[$('#drawer').open ? 'replaceState' : 'pushState']({ drawer: true }, '', urlFor(state, e.key));
  syncDrawer();
}

const openKey = () => new URLSearchParams(location.search).get('e');
function markOpen() {
  const e = $('#drawer').open ? byKey.get(openKey()) : null;
  for (const el of document.querySelectorAll('#view [data-open]')) el.classList.toggle('open-now', el.dataset.open === e?.key);
  for (const el of document.querySelectorAll('#view [data-city]')) el.classList.toggle('open-now', Boolean(e) && el.dataset.city === e.city);
}

// On a wide screen the drawer stands beside the list, which makes room without losing its place.
const sideBySide = matchMedia('(min-width: 1100px)');
function makeRoom(on) {
  if (document.body.classList.contains('peek') === on) return;
  const key = openKey() || makeRoom.key;
  makeRoom.key = key;
  const find = () => (key && $(`#view [data-k="${CSS.escape(key)}"], #view [data-open="${CSS.escape(key)}"]`)) || [...document.querySelectorAll('#view .ev, #view tr, #view .lane')].find((el) => el.getBoundingClientRect().bottom > 140);
  const was = find()?.getBoundingClientRect().top;
  document.body.classList.toggle('peek', on);
  const now = find()?.getBoundingClientRect().top;
  if (was !== undefined && now !== undefined && scrollY > 0) scrollBy({ top: now - was, behavior: 'instant' });
  // An open city spreads its pins over the room that is left, so they are laid out again.
  if (state.view === 'map') { if (state.city) render(); else mapBox.api?.focus(state.city, mapBox.delta || state.zone === 'delta'); }
}

function syncDrawer() {
  const d = $('#drawer');
  const e = byKey.get(openKey());
  if (!e) { if (d.open) d.close(); return; }
  drawEvent(d, e);
  const beside = sideBySide.matches;
  if (!d.open) { if (beside) d.show(); else d.showModal(); } else $('#drawer-title').focus({ preventScroll: true });
  makeRoom(beside);
  markOpen();
  d.scrollTop = 0;
}

const closeButton = (d) => h('button.btn.x', { type: 'button', 'aria-label': T`Close`, title: T`Close (Esc)`, onclick: () => d.close() }, icon('close'));
const fact = (label, ...value) => h('div', null, h('dt', null, label), h('dd', null, ...value));

// The three things a pitch depends on, high in the drawer: until when, to whom, and whether the event is real.
function deadline(e) {
  if (e.from === null) return [T`No date yet`, T`the organizer gave none`];
  if (hasEnded(e)) return [T`Ended`, shortDay(e.to)];
  if (e.is_online) return [T`Online only`, T`no booth, ${until(e)}`];
  const left = pitchBy(e) - today;
  return left < 0 ? [T`Overdue`, T`was ${shortDay(pitchBy(e))}, event ${until(e)}`] : [longDay(pitchBy(e)), left ? T`${plural(left, 'day')} left` : T`last day`];
}
const isEmail = (v) => /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(v || '');
const contactName = (c) => (isEmail(c.value) ? T`Email` : T(c.type === 'whatsapp' ? 'WhatsApp' : c.type[0].toUpperCase() + c.type.slice(1)));
const contactLink = (c, label) => (isEmail(c.value) ? h('a', { href: 'mailto:' + c.value }, label || c.value) : out(c.value, label || contactName(c)));
const bestContacts = (e) => e.organizer.contacts.filter((c) => reaches(c) || c.type === 'organizer page').sort((a, b) => reaches(b) - reaches(a) || isEmail(b.value) - isEmail(a.value) || (b.type === 'whatsapp') - (a.type === 'whatsapp'));

function essentials(e) {
  const [by, note] = deadline(e), to = bestContacts(e), at = e.proof.checked_at;
  const cell = (label, main, sub, cls = '') => h('div' + cls, null, h('dt', null, label), h('dd', null, h('b', { dir: 'auto' }, main), h('small', null, sub)));
  return h('dl.essentials', null,
    cell(T`Pitch by`, by, note, by === T`Overdue` ? '.late' : PICKS.due(e) ? '.due' : ''),
    cell(T`Contact`, to.length ? contactLink(to[0], contactName(to[0])) : T`None stated`, to.length > 1 ? T`and ${to.length - 1} more` : to.length ? T`on its own page` : T`search links below`),
    cell(T`Proof`, out(e.proof.url, host(e.proof.url)), e.is_last_seen ? T`last seen ${shortDay(dayOf(e.last_seen))}` : T`checked ${shortDay(dayOf(at))}`));
}

function drawEvent(d, e) {
  const counted = radar.events.includes(e);
  const own = [...(clashes.get(e) || [])].sort(ORDER.score), at = shownNow.indexOf(e);
  const move = (by, label, id) => h('button.btn', { type: 'button', 'aria-label': label, title: `${label} (${by > 0 ? 'J' : 'K'})`, disabled: at < 0 || !shownNow[at + by], onclick: () => walk(by) }, icon(id));
  const say = (text) => h('bdi', { lang: langOf(text) }, text);
  put(d, [
    h('header', null, h('p', null, scoreBadge(e), typeMark(e), h('span', null, T(e.category) + (counted ? '' : T`, on Horizon`))), at >= 0 && [move(-1, T`Previous event`, 'prev'), move(1, T`Next event`, 'next')],
      h('button.btn', { type: 'button', 'aria-label': T`Copy link`, title: T`Copy link`, onclick: () => copyLink(e) }, icon('link')), closeButton(d)),
    e.from !== null && art(e),
    named('h2', e, { id: 'drawer-title', tabindex: '-1', autofocus: true }),
    h('p.when', null, h('b', null, e.from === null ? say(e.when_text || T`Date not announced`) : `${e.from === e.to ? longDay(e.from) : range(e.from, e.to)} ${parts(e.from).y}`), e.from !== null && COMMA + (hours(e) || T`time not stated`), h('br'), cityDot(e.zone), say(placeSays(e))),
    h('p.why.' + e.tier, null, h('b', null, T`Why ${e.score.toFixed(1)}: `), plainWhy(e)),
    essentials(e),
    h('div.acts.pin-low', null,
      h('button.btn.main', { type: 'button', 'data-f': 'pitch', onclick: () => openDock(e) }, icon('pen'), hasDraft(e) ? T`Open your draft` : T`Write a pitch`),
      isWeb(e.event_url) && h('a.btn', { href: e.event_url, target: '_blank', rel: 'noopener noreferrer' }, T`Official page`, icon('open')),
      counted && h('button.btn.star', { type: 'button', 'aria-pressed': stars().has(e.id), title: T`Saved in this browser only`, onclick: (ev) => star(e, ev.currentTarget) }, icon('star'), T`Shortlist`)),
    h('section.contacts', null, h('h3', null, T`Contacts`),
      e.organizer.contacts.length
        ? h('ul', null, e.organizer.contacts.map((c) => h('li', null, contactLink(c), isWeb(c.found_at) && h('small', null, T`found on `, out(c.found_at, host(c.found_at))))))
        : h('p.meta', null, T`No contact stated on the event page.`),
      h('p.searches', null, h('span.meta', null, T`Search`), searches(e.organizer.name || e.title))),
    h('section', null, h('h3', null, T`Proof`), h('dl', null,
      fact(T`Checked`, `${T(e.proof.kind)}${COMMA}${shortDay(dayOf(e.proof.checked_at))} ${clock(e.proof.checked_at)}. `, out(e.proof.url, host(e.proof.url))),
      fact(T`Found on`, e.sources.map((s, i) => [i ? COMMA : '', out(s.url, say(sourceName(s.name)))])),
      fact(T`Seen`, T`first ${shortDay(dayOf(e.first_seen))}, last ${shortDay(dayOf(e.last_seen))} ${clock(e.last_seen)}`),
      e.is_last_seen && fact(T`Expires`, h('span.late', null, `${staleSays(e)}.`)))),
    h('section', null, h('h3', null, T`Price and audience`), h('dl', null,
      fact(T`Price`, say(T(e.price_text || T`Not stated`))),
      fact(T`Attendance`, e.footfall ? [T`${e.footfall.number.toLocaleString('en')} stated on `, out(e.footfall.source, host(e.footfall.source))] : T`Not stated`),
      fact(T`Organizer`, say(e.organizer.name || T`Not stated`)),
      fact(T`Score`, sums(e).join(COMMA)),
      e.when_text && fact(T`Date as published`, say(e.when_text)),
      e.more_dates.length > 0 && fact(T`More dates`, e.more_dates.map((x) => shortDay(dayOf(x))).join(COMMA))),
      h('p.action', null, T(e.action))),
    own.length > 0 && h('section.clash-box', null, h('h3', null, icon('clash'), T`${clashName(e)} in ${T(e.city)}`),
      h('ul', null, own.map((o) => h('li', null, h('b.num.' + o.tier, null, o.score.toFixed(1)), ' ', named('button.link', o, { type: 'button', onclick: () => openEvent(o) }), ` ${range(o.from, o.to)}${COMMA}${SEVERITY[severity(e, o)].toLowerCase()}`)))),
    (e.from !== null || isWeb(e.registration_url)) && h('section', null, h('h3', null, T`Save the date`), h('div.acts', null,
      isWeb(e.registration_url) && h('a.btn', { href: e.registration_url, target: '_blank', rel: 'noopener noreferrer' }, T`Register`),
      e.from !== null && h('a.btn', { href: googleCalendar(e), target: '_blank', rel: 'noopener noreferrer' }, T`Google Calendar`),
      e.from !== null && h('button.btn', { type: 'button', onclick: () => download('event.ics', 'text/calendar;charset=utf-8', ics([e])) }, T`Apple Calendar`))),
    e.changed && h('section', null, h('h3', null, T`Changed`), h('ul', null, e.changed.what.map(([k, was, now]) => h('li', null,
      T`${T(k)[0].toUpperCase() + T(k).slice(1)} was `, h('bdi', null, k === 'date' ? longDay(dayOf(was)) : was), T`, now `, h('b', null, h('bdi', null, k === 'date' ? longDay(dayOf(now)) : now)))),
    h('li', null, T`Noticed ${shortDay(dayOf(e.changed.at))}`))),
    h('section', null, h('h3', null, T`Description`), h('p.desc', { dir: 'auto', lang: langOf(e.description || T`Not stated`) }, e.description || T`Not stated`))]);
}

function star(e, button) {
  const ids = stars();
  if (!ids.delete(e.id)) ids.add(e.id);
  keepStars(ids);
  const on = stars().has(e.id);
  button?.setAttribute('aria-pressed', on);
  toast(on ? T`On your shortlist, in this browser` : ids.has(e.id) ? T`This browser does not allow saving` : T`Removed from your shortlist`);
  buildFilters();
  readUrl();
}

/* ---------- pitch: one draft per event, in a dock that stays while you read. It never sends anything. ---------- */

let drafts = {}, draft = null; // drafts by event key: { key, purpose, lang, tone, text, edited }. `draft` is the one on show.
let folded = false;
const hasDraft = (e) => Boolean(drafts[e.key]?.edited);

// Only text someone changed is worth keeping. Anything else can be written again from the fields.
function keepDrafts() {
  for (const k of Object.keys(drafts)) if (!drafts[k].edited && drafts[k] !== draft) delete drafts[k];
  store.set('drafts', JSON.stringify({ at: draft?.key || '', folded, all: drafts }));
}

function readDrafts() {
  let saved = null;
  try { saved = JSON.parse(store.get('drafts') || 'null'); } catch (e) { /* unreadable, so there are none */ }
  // Earlier versions kept one draft under another name.
  if (!saved && store.get('draft')) { try { const one = JSON.parse(store.get('draft')); saved = { at: one.key, all: { [one.key]: one } }; store.set('draft', ''); } catch (e) { /* unreadable */ } }
  drafts = {}; // a draft whose event left the list stays saved, in case the event comes back
  for (const [k, d] of Object.entries(saved?.all || {})) if (typeof d?.text === 'string') drafts[k] = { ...d, key: k };
  draft = drafts[saved?.at] || null;
  folded = true;
}

// The list shows which events have a draft, so it follows when one is put away.
const draftsMoved = () => { buildFilters(); syncFields(); render(); };

function openDock(e) {
  const before = draft;
  draft = drafts[e.key] ||= { key: e.key, purpose: 'event', lang: LANG, tone: 'friendly', text: '', edited: false };
  folded = false;
  if (before && before !== draft) { keepDrafts(); if (before.edited) { draftsMoved(); toast(T`Your draft for ${iso(byKey.get(before.key).title)} is kept`); } }
  // The top layer covers everything else, so a drawer that fills the screen steps aside first.
  if ($('#drawer').matches(':modal')) { $('#drawer').addEventListener('close', () => setTimeout(drawDock, 60), { once: true }); $('#drawer').close(); } else drawDock();
}

function drawDock() {
  const d = $('#dock'), e = draft && byKey.get(draft.key);
  if (!e) { draft = null; if (d.open) d.close(); return; }
  const mine = draft;
  const field = (k, label, type, auto) => h('label', null, h('span', null, label),
    h('input', { name: k, type, dir: type === 'text' ? 'auto' : 'ltr', autocomplete: auto, value: store.get('pitch.' + k), required: k !== 'phone' }));
  const pick = (name, label, options) => h('fieldset.seg', null, h('legend.sr', null, label),
    Object.entries(options).map(([v, l]) => h('label', null, h('input', { type: 'radio', name, value: v, checked: mine[name] === v }), h('span', { lang: langOf(l) }, l))));
  const text = h('textarea', { rows: 11, 'aria-label': T`Pitch text`, oninput: () => { mine.text = text.value; mine.edited = true; own.hidden = false; keepDrafts(); } });
  const own = h('p.own', { hidden: !mine.edited }, h('button.link', { type: 'button', onclick: () => { mine.edited = false; write(); } }, T`Write it again from the fields`),
    h('button.link', { type: 'button', onclick: () => { if (!confirm(T`Delete this draft? This cannot be undone.`)) return; mine.edited = false; d.close(); toast(T`Draft deleted`); } }, T`Delete draft`));
  const to = bestContacts(e), email = e.organizer.contacts.map((c) => c.value).find(isEmail);
  const chat = e.organizer.contacts.find((c) => c.type === 'whatsapp' && /^https:\/\/wa\.me\/\d+$/.test(c.value));
  const sender = () => [store.get('pitch.name'), store.get('pitch.email')].filter(Boolean).join(', ') || T`add your name and email`;
  const from = h('details.from', { open: !store.get('pitch.name') || !isEmail(store.get('pitch.email')) }, h('summary', null, h('span', null, T`From`), h('bdi', null, sender())),
    h('div.pair', null, field('name', T`Your name`, 'text', 'name'), field('email', T`Email`, 'email', 'email')), field('phone', T`Phone (optional)`, 'tel', 'tel'));
  const ready = (run) => (ev) => { if (!form.checkValidity()) from.open = true; if (form.reportValidity()) run(ev); };
  const write = () => {
    const f = Object.fromEntries(new FormData(form));
    for (const k of ['name', 'email', 'phone']) store.set('pitch.' + k, f[k].trim());
    from.querySelector('summary bdi').textContent = sender();
    Object.assign(mine, { purpose: f.purpose, lang: f.lang, tone: f.tone });
    if (!mine.edited) mine.text = pitch(e, f);
    text.value = mine.text;
    text.dir = mine.lang === 'ar' ? 'rtl' : 'ltr';
    text.lang = mine.lang;
    own.hidden = !mine.edited;
    log.hidden = mine.purpose === 'again';
    keepDrafts();
  };
  const log = h('p.log', null, T`Sent it? `, h('button.link', { type: 'button', title: T`Event, organizer, link, Sent, your name, today and the day to follow up`, onclick: ready((ev) => copy(sheetRow(e), ev.currentTarget, T`Row copied. In the Outreach tab, choose the first empty Event cell and press Ctrl+Shift+V.`)) }, T`Copy its row for the Outreach sheet`));
  const form = h('form.pitch', { onsubmit: (ev) => ev.preventDefault(), oninput: (ev) => ev.target !== text && write() },
    h('p.to', null, h('span', null, T`To`), to.length ? contactLink(to[0]) : T`No contact stated. Use the search links in the event.`),
    from,
    h('div.pair.uneven', null, pick('lang', T`Language`, { en: 'English', ar: 'العربية' }), pick('tone', T`Tone`, { friendly: T`Friendly`, formal: T`Formal`, short: T`Short` })),
    pick('purpose', T`Purpose`, { event: T`Booth`, pr: T`PR collab`, again: T`Follow-up` }),
    text, own,
    h('div.acts', null,
      h('button.btn.main', { type: 'button', onclick: ready((ev) => copy(text.value, ev.currentTarget)) }, T`Copy pitch`),
      email && h('button.btn', { type: 'button', onclick: ready(() => { location.href = `mailto:${email}?subject=${encodeURIComponent(e.title)}&body=${encodeURIComponent(text.value)}`; }), title: T`Opens your mail app with the pitch filled in` }, T`Email`),
      chat && h('button.btn', { type: 'button', onclick: ready(() => open(`${chat.value}?text=${encodeURIComponent(text.value)}`, '_blank', 'noopener')), title: T`Opens WhatsApp with the pitch filled in` }, T`WhatsApp`),
      e.from !== null && !hasEnded(e) && h('button.btn', { type: 'button', title: T`Copies the pitch and opens Google Calendar with the contacts filled in`, onclick: ready((ev) => { copy(text.value, ev.currentTarget); open(googleCalendar(e), '_blank', 'noopener'); }) }, T`Calendar`)),
    log, h('p.meta', null, T`Nothing is sent from here. Your details and drafts stay in this browser.`));
  const fold = (small) => { folded = small; keepDrafts(); d.classList.toggle('small', small); size.replaceChildren(icon(small ? 'up' : 'min')); size.setAttribute('aria-label', small ? T`Open the pitch` : T`Minimize the pitch`); size.title = size.getAttribute('aria-label'); };
  const size = h('button.btn', { type: 'button', onclick: () => fold(!folded) });
  const [by] = deadline(e);
  put(d, [h('header', null, h('button.t', { type: 'button', id: 'dock-title', onclick: () => fold(!folded) }, h('small.meta', null, inTimeToPitch(e) ? T`Pitch by ${by}` : T`Pitch`), named('span.name', e)), size,
    h('button.btn', { type: 'button', 'aria-label': T`Close, your changes are kept`, title: T`Close, your changes are kept (Esc)`, onclick: () => d.close() }, icon('close'))), form]);
  fold(folded);
  write();
  if (!d.open) d.show();
  if (!folded) (store.get('pitch.name') ? text : form.elements.name).focus({ preventScroll: true });
}

// The first seven columns of the team's Outreach tab. Its other columns fill themselves in.
const CHECK_BACK = 4; // days of silence before a follow-up
const sheetRow = (e) => [e.title, e.organizer.name, e.event_url, 'Sent', store.get('pitch.name'), isoDay(today), isoDay(today + CHECK_BACK)]
  .map((v) => noFormula(String(v ?? '').replace(/\s+/g, ' ').trim())).join('\t');

// What a booth means at each type of event: what we ask for, then the question in the friendly, formal and short tone.
const kindOf = (e) => (isTalk(e) ? 'talks' : e.category === 'Career fair' || /\b(fair|expo)\b|edu ?gate|معرض/i.test(e.title) ? 'fair' : e.category === 'Hackathon or youth summit' ? 'youth' : 'any');
const ASKS = {
  en: {
    any: ['run a small booth and talk to students about volunteering and internships abroad', 'Are there still places for exhibitors or community partners, and what are the terms and cost?', 'Could you kindly let us know whether places for exhibitors or community partners are still available, and on what terms and at what cost?', 'Is there still a place for a small student booth? One table, two or three people. What are the terms and cost?'],
    talks: ['have a small table in the break area and talk to your audience between sessions about volunteering and internships abroad', 'Are you still taking community partners, and what are the terms and cost?', 'Could you kindly let us know whether you are still accepting community partners, and on what terms and at what cost?', 'Is there still a place for a small table in the break area? Two or three people. What are the terms and cost?'],
    fair: ['have a stand among your exhibitors and show visitors how they can volunteer or intern abroad', 'Which stands are still free, what do they cost, and is there a rate for youth organizations?', 'Could you kindly let us know which stands are still available, their cost, and whether there is a rate for youth organizations?', 'Which exhibitor stands are still free, what do they cost, and is there a rate for youth organizations?'],
    youth: ['have a small table during registration and breaks and tell participants about volunteering and internships abroad', 'Are you still taking community partners, and what are the terms and cost? If the program has room, we can also give participants a five-minute talk.', 'Could you kindly let us know whether you are still accepting community partners, and on what terms and at what cost? If the program allows, we could also give participants a five-minute talk.', 'Is there still a place for a small table during registration and breaks? Two or three people. What are the terms and cost?'],
  },
  ar: {
    any: ['المشاركة بركن صغير نتحدث فيه مع الطلاب عن فرص التطوع والتدريب في الخارج', 'هل ما زالت هناك أماكن متاحة للعارضين أو الشركاء؟ وما الشروط والتكلفة؟', 'نرجو إفادتنا بمدى توافر أماكن للعارضين أو الشركاء، وبالشروط والتكلفة.', 'هل يوجد مكان لركن صغير؟ نحتاج إلى طاولة ومكان لشخصين أو ثلاثة. وما الشروط والتكلفة؟'],
    talks: ['المشاركة بطاولة صغيرة في منطقة الاستراحة، نتحدث فيها مع الحضور بين الفقرات عن فرص التطوع والتدريب في الخارج', 'هل ما زال باب الشراكة المجتمعية مفتوحًا؟ وما الشروط والتكلفة؟', 'نرجو إفادتنا بإمكانية الانضمام إلى شركاء الفعالية، وبالشروط والتكلفة.', 'هل يوجد مكان لطاولة صغيرة في منطقة الاستراحة؟ نحن شخصان أو ثلاثة. وما الشروط والتكلفة؟'],
    fair: ['المشاركة بجناح بين العارضين، نعرّف فيه الزوار بفرص التطوع والتدريب في الخارج', 'ما الأجنحة المتاحة الآن، وما تكلفتها؟ وهل هناك سعر خاص للمنظمات الشبابية؟', 'نرجو إفادتنا بالأجنحة المتاحة وتكلفتها، وبما إذا كان هناك سعر خاص للمنظمات الشبابية.', 'ما الأجنحة المتاحة للعارضين، وما تكلفتها؟ وهل هناك سعر خاص للمنظمات الشبابية؟'],
    youth: ['المشاركة بطاولة صغيرة وقت التسجيل والاستراحات، نعرّف فيها المشاركين بفرص التطوع والتدريب في الخارج', 'هل ما زال باب الشراكة المجتمعية مفتوحًا؟ وما الشروط والتكلفة؟ ويمكننا أيضًا تقديم كلمة من خمس دقائق للمشاركين إن سمح البرنامج.', 'نرجو إفادتنا بإمكانية الانضمام إلى شركاء الفعالية، وبالشروط والتكلفة. ويمكننا كذلك تقديم كلمة من خمس دقائق للمشاركين إن سمح البرنامج.', 'هل يوجد مكان لطاولة صغيرة وقت التسجيل والاستراحات؟ نحن شخصان أو ثلاثة. وما الشروط والتكلفة؟'],
  },
};
// A second message, for an organizer who has not answered the first.
const AGAIN = {
  en: { friendly: "I wrote to you a few days ago about AIESEC taking part, and I wanted to check that it reached you.\n\nIs there still a place for us? If someone else handles this, could you point me to them?\n\nThank you,",
    formal: 'I wrote to you recently about AIESEC taking part in the event, and I would like to make sure that my message reached you.\n\nCould you kindly let us know whether this is still possible, or refer me to the person responsible for partnerships?\n\nKind regards,',
    short: 'Did my last message reach you? Is there still a place for AIESEC?\n\nThank you,' },
  ar: { friendly: 'أرسلنا إليكم رسالة قبل أيام عن مشاركة أيسك في الفعالية، ونود التأكد من وصولها.\n\nهل ما زالت المشاركة ممكنة؟ وإن كان هناك مسؤول آخر عن الشراكات، فهل يمكن إرشادنا إليه؟\n\nشكرًا لكم،',
    formal: 'سبق أن راسلناكم بشأن مشاركة أيسك في الفعالية، ونود التأكد من وصول رسالتنا.\n\nنرجو إفادتنا بإمكانية المشاركة، أو باسم المسؤول عن الشراكات.\n\nوتفضلوا بقبول فائق الاحترام،',
    short: 'هل وصلتكم رسالتنا السابقة عن مشاركة أيسك؟ وهل ما زال هناك مكان؟\n\nشكرًا لكم،' },
};

function pitch(e, f) {
  const name = f.name.trim() || (f.lang === 'ar' ? '[اسمك]' : '[your name]');
  const sign = [name, f.email, f.phone].map((s) => s.trim()).filter(Boolean).join('\n');
  const to = e.organizer.name, pr = f.purpose === 'pr', again = f.purpose === 'again' && AGAIN[f.lang][f.tone], [ask, friendly, formal, short] = ASKS[f.lang][kindOf(e)];
  const day = (locale) => (e.from === null ? e.when_text || ''
    : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(e.from * 864e5));
  // Event names sit on their own line in Arabic, so Latin titles cannot reorder the sentence.
  if (f.lang === 'ar') {
    const about = [e.title, day('ar-EG-u-nu-latn'), e.city && place(e)].filter(Boolean).join('\n');
    const text = {
      friendly: [`السلام عليكم،\n\nأنا ${name} من منظمة أيسك في مصر، وهي منظمة يديرها الشباب. أكتب إليكم بخصوص:`,
        pr ? 'نود التعاون معكم إعلاميًا: ننشر عن الفعالية بين الطلاب المتابعين لنا، وتذكرون أيسك ضمن الجهات المتعاونة. ويمكننا الاتفاق على شكل المحتوى ومواعيد النشر بما يناسبكم.\n\nهل يمكن تحديد مكالمة قصيرة هذا الأسبوع، أو إرشادي إلى المسؤول عن الشراكات؟\n\nشكرًا لكم،'
          : `نود ${ask}. نحتاج إلى طاولة ومكان لشخصين أو ثلاثة.\n\n${friendly}\n\nشكرًا لكم،`],
      formal: [`السادة الكرام،\nتحية طيبة وبعد،\n\nأتواصل معكم باسم منظمة أيسك في مصر، وهي منظمة يديرها الشباب، بخصوص:`,
        pr ? 'نقترح تعاونًا إعلاميًا ننشر بموجبه عن الفعالية بين الطلاب المتابعين لنا، مقابل ذكر أيسك ضمن الجهات المتعاونة، على أن يُتفق على المحتوى ومواعيد النشر بما يناسبكم.\n\nنرجو التكرم بتحديد موعد لمكالمة قصيرة، أو إفادتنا باسم المسؤول عن الشراكات.\n\nوتفضلوا بقبول فائق الاحترام،'
          : `نرغب في ${ask}. ونحتاج إلى طاولة ومكان لشخصين أو ثلاثة.\n\n${formal}\n\nوتفضلوا بقبول فائق الاحترام،`],
      short: [`السلام عليكم، معكم ${name} من منظمة أيسك في مصر بخصوص:`,
        pr ? 'هل يناسبكم تعاون إعلامي؟ ننشر عن الفعالية بين طلابنا، وتذكرون أيسك ضمن الجهات المتعاونة.\n\nشكرًا لكم،' : `${short}\n\nشكرًا لكم،`],
    }[f.tone];
    return `${text[0]}\n\n${about}\n\n${again || text[1]}\n${sign}`;
  }
  const about = `${e.title}${day('en-GB') ? ` (${day('en-GB')}${e.city ? ', ' + e.city : ''})` : ''}`;
  const team = to ? ` ${to} team` : '';
  const text = {
    friendly: [`Hello${team},\n\nI'm ${name} from AIESEC in Egypt, a youth-run organization. I'm writing about ${about}.`,
      pr ? "We'd like to work with you on PR: we share the event with the students who follow us, and you list AIESEC among your community partners. We can agree on the content and posting dates that suit you.\n\nCould we have a short call this week, or could you point me to the person who handles partnerships?\n\nThank you,"
        : `We'd like to ${ask}. We need one table and space for two or three people.\n\n${friendly}\n\nThank you,`],
    formal: [`Dear${team || ' organizers'},\n\nMy name is ${name}, and I am writing on behalf of AIESEC in Egypt, a youth-run organization, regarding ${about}.`,
      pr ? 'We would like to propose a PR collaboration. We would share the event with the students who follow us, and you would list AIESEC among your community partners. The content and posting dates can be agreed to suit you.\n\nWould a short call be possible, or could you kindly refer me to the person responsible for partnerships?\n\nKind regards,'
        : `We would like to ${ask}. We would need one table and space for two or three people.\n\n${formal}\n\nKind regards,`],
    short: [`Hello${team},\n\n${name} from AIESEC in Egypt here, about ${about}.`,
      pr ? 'Would you be open to a PR swap? We share the event with our students, and you list AIESEC as a community partner.\n\nThank you,' : `${short}\n\nThank you,`],
  }[f.tone];
  return `${text[0]}\n\n${again || text[1]}\n${sign}`;
}

/* ---------- calendar links ---------- */

const ymd = (day) => new Date(day * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
const utc = (iso) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');

function calendarDates(e) {
  if (!e.has_time || !clock(e.start)) return [ymd(e.from), ymd(e.to + 1), true];
  return [utc(e.start), clock(e.end) ? utc(e.end) : utc(e.start), false];
}

function googleCalendar(e) {
  const [a, b] = calendarDates(e);
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE', text: e.title, dates: `${a}/${b}`, location: place(e), details: [e.event_url, ...e.organizer.contacts.map((c) => c.value)].filter(Boolean).join('\n'),
  });
}

function ics(events) {
  const esc = (text) => text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
  // The format limits a line to 75 bytes, and an Arabic letter or an emoji takes several.
  const size = (c) => { const code = c.codePointAt(0); return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4; };
  const wrap = (line) => { let text = '', used = 0; for (const c of line) { if (used + size(c) > 74) { text += '\r\n '; used = 1; } text += c; used += size(c); } return text; };
  const one = (e) => {
    const [a, b, whole] = calendarDates(e);
    return ['BEGIN:VEVENT', `UID:${e.key}@egypt-b2c-radar`, `DTSTAMP:${utc(radar.generated_at)}`, `DTSTART${whole ? ';VALUE=DATE' : ''}:${a}`, b !== a && `DTEND${whole ? ';VALUE=DATE' : ''}:${b}`,
      `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(place(e))}`, `URL:${e.event_url}`, 'END:VEVENT'];
  };
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Egypt B2C RADAR//EN', ...events.flatMap(one), 'END:VCALENDAR', ''].filter((l) => l !== false).map(wrap).join('\r\n');
}

/* ---------- sources and display panel ---------- */

function sourceRow(s) {
  const at = (iso) => shortDay(dayOf(iso)) + COMMA + clock(iso);
  const facts = [
    Number.isFinite(s.before) && s.before !== s.count && T`${s.before} in the run before` + (hasDropped(s) ? T`, so check this source` : ''),
    s.status === 'Failed' && s.last_ok && T`last read properly ${at(s.last_ok)}`,
    s.cost && s.cost.seconds > 0 && T`${s.cost.seconds.toFixed(1)} s`,
    s.cost && s.cost.reused > 0 && T`${plural(s.cost.reused, 'unchanged page')} not opened again`,
  ].filter(Boolean).join(' · ');
  return h('li', null, statusMark(s),
    h('span', null, bidi(sourceName(s.name))), h('b', null, String(s.count)),
    s.note && h('small', null, noteSays(s.note.split('\n')[0])), facts && h('small', null, facts));
}

function setTheme(id) {
  const apply = () => {
    document.documentElement.dataset.theme = id;
    $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  };
  store.set('theme', id);
  if (document.startViewTransition && !calm.matches) document.startViewTransition(apply).ready.catch(() => {}); else apply(); // a newer switch skips the older fade
}

// The page is built in one language, so a change loads it again at the same place. Drafts and the shortlist are kept in the browser.
function setLang(id) {
  if (running) { toast(T`A run is already in progress.`); return; }
  store.set('lang', id);
  const p = new URLSearchParams(location.search);
  if (id === 'ar') p.set('lang', id); else p.delete('lang');
  location.replace(location.pathname + (p.size ? '?' + p : ''));
}

const nextTheme = () => { const all = Object.keys(THEMES), next = all[(all.indexOf(document.documentElement.dataset.theme) + 1) % all.length]; setTheme(next); toast(T`${THEMES[next]} theme`); };

function openPanel() {
  $('#palette').close();
  const d = $('#panel');
  const made = radar.generated_at;
  const age = today - dayOf(made);
  const stale = radar.events.filter((e) => e.is_last_seen);
  put(d, [
    h('header', null, h('h2', { id: 'panel-title', tabindex: '-1', autofocus: true }, T`Sources and display`), closeButton(d)),
    h('section', null, h('h3', null, T`Sources`),
      h('p.meta', null, T`Last run ${shortDay(dayOf(made))}, ${clock(made)} Cairo time` + (age > 0 ? T`, ${plural(age, 'day', true)} ago` : '') + T`. ${plural(radar.sources.filter(isSick).length, 'source')} to look at.`),
      stale.length > 0 && h('p.meta', null, T`${plural(stale.length, 'event')} from a source that did not answer. Each leaves the list ${KEPT} days after it was last seen, the first after ${shortDay(Math.min(...stale.map((e) => dayOf(e.last_seen))) + KEPT)}.`),
      h('ul.sources', null, [...radar.sources].sort(byHealth).map(sourceRow))),
    h('section', null, h('h3', null, T`Theme`), h('fieldset.seg', null, h('legend.sr', null, T`Theme`),
      Object.entries(THEMES).map(([id, label]) => h('label', null,
        h('input', { type: 'radio', name: 'theme', value: id, checked: document.documentElement.dataset.theme === id, onchange: () => setTheme(id) }), h('span', null, label)))),
      h('label.check', null, h('input', { type: 'checkbox', checked: isDense(), onchange: toggleDensity }), h('span', null, T`Compact rows`)),
      flatBecause() ? h('p.meta', null, T`The map is drawn flat because ${flatBecause()}.`)
        : h('label.check', null, h('input', { type: 'checkbox', checked: store.get('3d') !== 'off', onchange: (ev) => { store.set('3d', ev.target.checked ? 'on' : 'off'); if (ev.target.checked) location.reload(); else stage?.goFlat('off'); } }), h('span', null, T`3D map`))),
    h('section', null, h('h3', null, T`Download the ${plural(shownNow.length, 'event')} shown`), h('div.acts', null,
      h('button.btn', { type: 'button', onclick: exportCsv }, 'CSV'), h('button.btn', { type: 'button', onclick: exportIcs }, T`Calendar (ICS)`)),
      h('h3', null, T`Download all ${radar.events.length} events`), h('div.acts', null,
      h('a.btn', { href: 'events.xlsx', download: true }, 'Excel'), h('a.btn', { href: 'events.csv', download: true }, 'CSV'),
      h('button.btn', { type: 'button', onclick: () => exportLeads(leadRows(radar.events)) }, T`Leads CSV`))),
    h('section', null, h('h3', null, T`Team tools`), h('div.acts', null, h('button.btn', { type: 'button', onclick: () => openTeam() }, T`Add an event`),
      radar.review.length > 0 && h('button.btn', { type: 'button', onclick: () => { d.close(); goQueue(); } }, T`Posts that need a date`)))]);
  d.showModal();
  d.scrollTop = 0;
}

/* ---------- team tools: passcode, Scrape now, add an event, Facebook clipper ---------- */

const later = (ms) => new Promise((done) => setTimeout(done, ms));
let running = false;

const serverSays = (text) => { const [, field] = text.match(/^Check this field: (.+)\.$/) || []; return field ? T`Check this field: ${T(field)}.` : T(text); };
async function ask(action, more) {
  let res, body;
  try {
    res = await fetch('api/radar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, passcode: store.get('passcode'), ...more }),
    });
    body = await res.json();
  } catch (e) { throw new Error(T`The server did not answer. Check your connection and try again.`); }
  if (!res.ok) {
    if (res.status === 401) store.set('passcode', '');
    throw Object.assign(new Error(serverSays(body.error || T`Something went wrong.`)), { status: res.status });
  }
  return body;
}

// Follows a GitHub run until its dataset is live on this site. `show` gets the real step name.
async function follow(run, show) {
  let misses = 0;
  for (;;) {
    let p;
    try { p = await ask('status', { run }); misses = 0; } catch (e) {
      if (e.status === 401 || ++misses > 5) throw e;
      await later(5000);
      continue;
    }
    if (p.done && !p.ok) throw Object.assign(new Error(p.step ? T`The run stopped at: ${T(p.step)}.` : T`The run was canceled.`), { url: p.url, step: p.step });
    show(p.done ? T`Updating the site` : T(p.step || T`Starting`));
    if (p.done) break;
    await later(5000);
  }
  for (const end = Date.now() + 6 * 6e4; Date.now() < end; await later(4000)) {
    const data = await fetch('events.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => null);
    // A later run may already have replaced this one. Run numbers only go up.
    if (data && data.run && Number(data.run.id) >= run) { await load(); return data; }
  }
  throw new Error(T`The run finished, but the site has not updated yet. Reload in a few minutes.`);
}

async function scrapeNow() {
  if (running) { toast(T`A run is already in progress.`); return; }
  if (!store.get('passcode')) { openTeam(); return; }
  const button = $('#scrape'), label = $('#scrape span');
  running = true;
  button.classList.add('busy');
  const show = (text) => { label.textContent = text; };
  show(T`Starting`);
  try {
    const { run, joined } = await ask('scrape');
    toast(joined ? T`A run is already in progress. Following it.` : T`Started. The button shows each step until the new list is live.`, 6000);
    const data = await follow(run, show);
    const failed = data.sources.filter((s) => s.status === 'Failed').map(shortSource);
    toast(T`Done: ${plural(data.events.length, 'event')}, ${data.run.new} new, ${data.run.removed} removed.` + (failed.length ? T` Failed: ${failed.join(COMMA)}.` : ''), 9000);
  } catch (e) {
    if (e.status === 401) openTeam();
    toast(e.message, 9000);
  } finally {
    running = false;
    button.classList.remove('busy');
    show(T`Scrape`);
  }
}

const google = (q) => 'https://www.google.com/search?tbs=qdr:m&q=' + encodeURIComponent(q);
const SOCIAL = [
  [T`Facebook events: student events in Egypt`, 'https://www.facebook.com/events/search/?q=' + encodeURIComponent('student Egypt')],
  [T`Facebook events: ملتقى توظيف`, 'https://www.facebook.com/events/search/?q=' + encodeURIComponent('ملتقى توظيف')],
  [T`Facebook events: hackathon in Cairo`, 'https://www.facebook.com/events/search/?q=' + encodeURIComponent('hackathon Cairo')],
  [T`Instagram posts, last month: university events`, google('site:instagram.com (summit OR conference OR "career fair" OR hackathon) (Cairo OR Egypt) university')],
  [T`Instagram posts, last month: in Arabic`, google('site:instagram.com (مؤتمر OR ملتقى OR معرض OR هاكاثون) (جامعة OR طلاب) مصر')],
  [T`Facebook posts, last month: call for partners`, google('site:facebook.com ("call for partners" OR "call for sponsors" OR exhibitors) students Egypt')],
];

function openTeam(clip) {
  $('#palette').close();
  $('#panel').close();
  const d = $('#team');
  const top = (title) => h('header', null, h('h2', { id: 'team-title', tabindex: '-1' }, title), closeButton(d));
  if (!store.get('passcode')) {
    const input = h('input', { type: 'password', name: 'passcode', autocomplete: 'current-password', required: true, autofocus: true });
    const said = h('p.said', { role: 'alert' });
    put(d, [top(T`Team tools`), h('section', null, h('form.pitch', {
      onsubmit: async (ev) => {
        ev.preventDefault();
        said.textContent = T`Checking`;
        store.set('passcode', input.value);
        try { await ask('check'); openTeam(clip); } catch (e) { store.set('passcode', ''); said.textContent = e.message; input.select(); }
      },
    }, h('p.meta', null, T`Viewing is open to everyone. Scrape now and adding events need the team passcode.`),
    h('label', null, h('span', null, T`Team passcode`), input), h('button.btn.main', { type: 'submit' }, T`Unlock`), said))]);
  } else {
    put(d, [top(T`Team tools`),
      h('section', null, addForm(clip)),
      h('section', null, h('h3', null, T`Clip from any page`),
        h('p.meta', null, T`Drag this to your bookmarks bar. Click it on a Facebook event, an Instagram post or any event page, and the form above opens with what that page states. Select text first to use it as the description.`),
        h('div.acts', null, h('a.btn', {
          href: `javascript:${encodeURIComponent(`(${radarClip})(${JSON.stringify(location.origin + location.pathname)})`)}`,
          onclick: (ev) => { ev.preventDefault(); toast(T`Drag it to the bookmarks bar instead of clicking it.`); },
        }, T`Clip to RADAR`)),
        h('p.meta', null, T`On Android, install this site from the Chrome menu. RADAR then appears in the Share list of other apps.`)),
      h('section', null, h('h3', null, T`Look on social media`),
        h('p.meta', null, T`These searches open in a new tab, with your own account where one is needed. Clip what you find.`),
        h('ul', null, SOCIAL.map(([label, url]) => h('li', null, out(url, label))))),
      h('section', null, h('h3', null, T`This device`), h('p.meta', null, T`The passcode is saved in this browser.`),
        h('div.acts', null, h('button.btn', { type: 'button', onclick: () => { store.set('passcode', ''); openTeam(); } }, T`Forget passcode`)))]);
  }
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

function addForm(clip = {}) {
  const field = (name, label, type, limit, more) => h('label', null, h('span', null, label),
    h(type === 'area' ? 'textarea' : 'input', { name, type: type === 'area' ? null : type, rows: type === 'area' ? 4 : null, maxlength: limit, dir: 'auto', value: clip[name] || '', ...more }));
  const tick = (name, label, more) => h('label.check', null, h('input', { type: 'checkbox', name, value: '1', ...more }), h('span', null, label));
  const said = h('p.said', { role: 'status' });
  const button = h('button.btn.main', { type: 'submit' }, T`Add event`);
  const last = new Date(Date.parse(new Date().toISOString().slice(0, 10)));
  last.setUTCMonth(last.getUTCMonth() + 6);
  const form = h('form.pitch', {
    onsubmit: async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
      const at = (day, time) => day && day + (time ? 'T' + time : '');
      const event = {
        ...Object.fromEntries(['title', 'url', 'when_text', 'place', 'address', 'organizer', 'price_text', 'registration_url', 'description'].map((k) => [k, f[k]])),
        start: at(f.start_day, f.start_time), end: at(f.end_day, f.end_time), in_egypt: f.in_egypt === '1', is_online: f.is_online === '1',
      };
      if (dayOf(f.end_day || f.start_day) < today) { said.textContent = T`This event is already over.`; return; }
      button.disabled = true;
      const show = (text) => { said.textContent = T`${text}. This takes one to three minutes.`; };
      show(T`Sending`);
      try {
        const { run } = await ask('add', { event });
        const data = await follow(run, show);
        $('#team').close();
        toast(T`Added "${event.title}". ${plural(data.events.length, 'event')} on the radar.`, 9000);
      } catch (e) {
        put(said, [e.step === 'Check the event' ? T`Not added: the event did not pass the checks. ` : e.message + ' ', e.url && out(e.url, T`See why on GitHub`)]);
        button.disabled = false;
      }
    },
  },
  h('h3', null, T`Add an event`),
  clip.notes && clip.notes.map((n) => h('p.meta', { dir: 'auto' }, n)),
  field('title', T`Title, exactly as announced`, 'text', 200, { required: true }),
  field('url', T`Link to the event page or post`, 'url', 500, { required: true, pattern: 'https://.+', title: T`A full address that starts with https://`, dir: 'ltr' }),
  h('div.pair', null, field('start_day', T`Starts on`, 'date', null, { required: true, max: last.toISOString().slice(0, 10) }), field('start_time', T`At (Cairo time)`, 'time')),
  h('div.pair', null, field('end_day', T`Ends on (optional)`, 'date'), field('end_time', T`At (optional)`, 'time')),
  field('place', T`Venue`, 'text', 200), field('address', T`City or address`, 'text', 300),
  tick('in_egypt', T`I checked: this event is in Egypt`, { required: !clip.is_online }), tick('is_online', T`Online only, with an Egyptian organizer`, {
    checked: clip.is_online, onchange: (ev) => { form.elements.in_egypt.required = !ev.target.checked; },
  }),
  field('organizer', T`Organizer`, 'text', 200), field('price_text', T`Price`, 'text', 100),
  field('registration_url', T`Registration link`, 'url', 500, { dir: 'ltr' }), field('when_text', T`Date as published`, 'text', 200),
  field('description', T`Description`, 'area', 1500),
  h('p.meta', null, T`The list is public. Leave out private phone numbers and personal emails.`),
  button, said);
  return form;
}

// '#add=' comes from the bookmark, but anyone can craft such a link: take plain text only, fill visible fields, send nothing.
function readClip() {
  if (!location.hash.startsWith('#add=')) return;
  const hash = location.hash;
  history.replaceState(history.state, '', location.pathname + location.search);
  let c;
  try { c = JSON.parse(decodeURIComponent(hash.slice(5))); } catch (e) { /* cut or broken link */ }
  if (!c || typeof c !== 'object') { toast(T`That clip could not be read. Open the event and click the bookmark again.`, 6000); return; }
  const text = (v, limit) => (typeof v === 'string' ? v.slice(0, limit) : '');
  const cairo = (v) => {
    // Without an offset the page states local time, and without a time it states none.
    const plain = text(v, 40).match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?)?$/);
    if (plain) return [plain[1], plain[2] || ''];
    const d = new Date(text(v, 40) || NaN);
    return Number.isNaN(+d) ? ['', ''] : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }).format(d).split(' ');
  };
  const clip = {
    title: text(c.title, 200), url: text(c.url, 500), place: text(c.place, 200), address: text(c.address, 300), when_text: text(c.when_text, 200),
    registration_url: text(c.registration_url, 500), description: text(c.description, 1500), is_online: c.is_online === true,
    organizer: (Array.isArray(c.hosts) ? c.hosts : []).filter((x) => typeof x === 'string').join(', ').slice(0, 200),
  };
  [clip.start_day, clip.start_time] = cairo(c.start);
  [clip.end_day, clip.end_time] = cairo(c.end);
  const missing = [['title', 'title'], ['start_day', 'start'], ['place', 'venue'], ['address', 'address'], ['organizer', 'organizer'], ['description', 'description']]
    .filter(([k]) => !clip[k]).map(([, l]) => T(l));
  const from = /(^|\.)facebook\.com$/.test(host(clip.url)) ? T`Facebook` : isWeb(clip.url) ? host(clip.url) : T`The page`;
  clip.notes = [
    c.is_canceled === true && T`${from} marks this event as canceled.`,
    c.found > 1 && T`That page lists ${plural(Number(c.found) || 0, 'event')}. Open the one you want and clip it, or fill in the date yourself.`,
    clip.when_text && T`${from} shows: ${clip.when_text}. Compare it with the Cairo time below.`,
    missing.length && T`${from} did not give: ${missing.join(COMMA)}. ` + (from === T`Facebook` ? T`Refresh it and clip again, or fill them in from what the organizer wrote.` : T`Fill them in from what the organizer wrote.`),
  ].filter(Boolean);
  openTeam(clip);
}

// Android's Share list opens this page with the shared text in the address. Same rule: plain text, visible fields, nothing sent.
function readShare() {
  const p = new URLSearchParams(location.search);
  const [title, text, url] = ['share_title', 'share_text', 'share_url'].map((k) => (p.get(k) || '').trim());
  if (!title && !text && !url) return;
  history.replaceState(null, '', urlFor(state));
  const link = (`${url} ${text}`.match(/https:\/\/[^\s"<>]+/) || [''])[0];
  const rest = text.replace(link, '').trim();
  openTeam({
    title: title.slice(0, 200), url: link.slice(0, 500), description: rest.slice(0, 1500),
    notes: [T`Shared from ${link ? host(link) : T`another app`}. ` + (link ? '' : T`No https link came with it. `) + T`Add the date and place from what the organizer wrote.`],
  });
}

/* ---------- Ctrl+K ---------- */

let options = [], pickAt = 0, actionsFor = null;

const eventActions = (e) => [
  { label: T`Open event`, id: 'event', run: () => openEvent(e) },
  isWeb(e.event_url) && { label: T`Official page`, id: 'open', run: () => open(e.event_url, '_blank', 'noopener') },
  { label: T`Write a pitch`, id: 'pen', run: () => openDock(e) },
  { label: T`Copy link`, id: 'link', run: () => copyLink(e) },
  radar.events.includes(e) && { label: stars().has(e.id) ? T`Remove from shortlist` : T`Add to shortlist`, id: 'star', run: () => star(e) },
  e.from !== null && { label: T`Add to Google Calendar`, id: 'calendar', run: () => open(googleCalendar(e), '_blank', 'noopener') },
  e.city && { label: T`Show ${T(e.city)} on the map`, id: 'map', run: () => set({ view: 'map', city: e.city, zone: '' }, true) },
].filter(Boolean);

const recents = () => store.get('recent').split('\n').filter(Boolean);
const keepRecent = (text) => { const q = text.replace(/\s+/g, ' ').trim(); if (q.length > 1) store.set('recent', [q, ...recents().filter((x) => fold(x) !== fold(q))].slice(0, 4).join('\n')); };

// Groups keep their order, except that a view or command you type by name comes before the events.
function paletteResults(q) {
  const words = fold(q).split(' ').filter(Boolean);
  const hit = (s) => words.every((w) => s.includes(w));
  if (actionsFor) return eventActions(actionsFor).filter((a) => hit(fold(a.label))).map((a) => ({ group: T`Actions`, ...a }));
  const recent = words.length ? [] : recents().map((text) => ({ group: T`Recent searches`, label: text, id: 'search', stay: true, run: () => { $('#palette-q').value = text; pickAt = 0; drawPalette(); $('#palette-q').focus(); } }));
  const views = Object.entries(VIEWS).map(([id, l], i) => ({ group: T`Views`, label: l, id, key: String(i + 1), run: () => set({ view: id }, state.view !== id) }));
  const commands = [
    ...['due', 'star', 'draft'].map((id) => [ONLY[id], () => set({ only: id }), 'filter']),
    [T`Clear filters`, clearFilters, 'close'],
    [T`Posts that need a date`, goQueue, 'date'],
    [T`Scrape now`, scrapeNow, 'scrape'],
    [T`Add an event`, () => openTeam(), 'plus'],
    [T`Sources and downloads`, openPanel, 'panel'],
    [T`Download the events shown, CSV`, exportCsv, 'down'],
    [T`Download the events shown, ICS`, exportIcs, 'date'],
    ...Object.entries(THEMES).map(([id, l]) => [T`${l} theme`, () => setTheme(id), 'theme']),
    [OTHER[1], () => setLang(OTHER[0]), 't-talk'],
    [T`Compact or roomy rows`, toggleDensity, 'dense', 'D'],
    [T`Keyboard shortcuts`, openKeys, 'dense', '?'],
  ].map(([label, run, id, key]) => ({ group: T`Commands`, label, run, id, key }));
  const all = [...radar.events, ...radar.horizon];
  const found = words.length ? all.filter((e) => hit(e.text)).sort(ORDER.score).sort((a, b) => hit(fold(b.title)) - hit(fold(a.title))).slice(0, 8)
    : (radar.events.some(PICKS.due) ? radar.events.filter(PICKS.due).sort(ORDER.score) : [...radar.events].sort(ORDER.score)).slice(0, 5);
  const events = found.map((e) => ({ group: words.length || !PICKS.due(e) ? T`Events` : T`Events to pitch this week`, label: e.title, e, run: () => openEvent(e) }));
  const others = [...views, ...commands].filter((c) => hit(fold(`${c.label} ${c.group}`)));
  const byName = words.length > 0 && others.some((c) => fold(c.label).startsWith(words.join(' ')));
  return byName ? [...others, ...events] : [...events, ...recent, ...others];
}

function drawPalette() {
  options = paletteResults($('#palette-q').value);
  pickAt = Math.min(pickAt, Math.max(options.length - 1, 0));
  let group;
  $('#palette-list').replaceChildren(...(options.length ? options.flatMap((o, i) => {
    const row = h('li' + (o.e ? '.' + o.e.tier : ''), { role: 'option', id: 'opt-' + i, 'aria-selected': i === pickAt, onclick: () => choose(i) },
      o.e ? h('i.mark', { 'aria-hidden': 'true' }) : icon(o.id), h('span', { dir: 'auto', lang: langOf(o.label) }, o.label),
      o.key ? h('kbd', null, o.key) : o.e && [h('small', null, [o.e.from === null ? bidi(o.e.when_text) || T`No date` : shortDay(o.e.from), T(o.e.city || '')].filter(Boolean).join(' · ')), h('b.num', null, h('span.sr', null, T`Score `), o.e.score.toFixed(1))]);
    if (o.group === group) return [row];
    group = o.group;
    return [h('li.head', { role: 'presentation' }, group), row];
  }) : [h('li.none', null, T`Nothing by that name. Try a venue or a city.`)]));
  $('#palette-q').setAttribute('aria-activedescendant', options.length ? 'opt-' + pickAt : '');
  $('#palette-back').hidden = !actionsFor;
  if (actionsFor) put($('#palette-back'), [actionsFor.title]).dir = 'auto';
  $('#palette-main').textContent = actionsFor || !options[pickAt]?.e ? T`Run` : T`Open event`;
  $('#palette-more').hidden = Boolean(actionsFor) || !options[pickAt]?.e;
  if (pickAt === 0) $('#palette-list').scrollTop = 0; else $('#opt-' + pickAt)?.scrollIntoView({ block: 'nearest' });
}

function choose(i) {
  const o = options[i];
  if (!o) return;
  if (!actionsFor && !o.stay && o.e) keepRecent($('#palette-q').value);
  if (!o.stay) $('#palette').close();
  o.run();
}

// The second layer: everything you can do with the event under the cursor.
let asked = ''; // the search to come back to from an event's actions
function showActions(e) {
  if (e) asked = $('#palette-q').value;
  $('#palette-q').value = e || !actionsFor ? '' : asked;
  actionsFor = e || null;
  pickAt = 0;
  $('#palette-q').placeholder = e ? T`Action` : T`Event, view or command`;
  drawPalette();
  $('#palette-q').focus();
}

function openPalette() {
  if (!radar || $('#palette').open) return;
  for (const id of ['#panel', '#more']) $(id).close();
  $('#palette').showModal();
  showActions(null);
}

/* ---------- the fourth tab on a phone ---------- */

function openMore() {
  const d = $('#more');
  const row = (id, label, run, side) => h('li', null, h('button', { type: 'button', onclick: () => { d.close(); run(); } }, icon(id), label, side && h('small', null, side)));
  const go = (id) => row(id, VIEWS[id], () => { set({ view: id }, state.view !== id); scrollTo(0, 0); });
  const sick = radar.sources.filter(isSick).length, waiting = radar.review.filter((r) => !dropped().has(r.url)).length;
  put(d, [h('header', null, h('h2', { id: 'more-title', tabindex: '-1', autofocus: true }, T`More`), closeButton(d)), h('ul', null,
    go('clash'), go('table'), go('leads'), waiting > 0 && row('date', T`Needs a date`, goQueue, String(waiting)),
    row('panel', T`Sources and display`, openPanel, sick ? T`${sick} to look at` : ''), row('scrape', T`Scrape now`, scrapeNow), row('plus', T`Add an event`, () => openTeam()),
    row('theme', T`Change theme`, nextTheme, THEMES[document.documentElement.dataset.theme]))]);
  d.showModal();
}

/* ---------- wiring ---------- */

// The phrases in index.html are English. In Arabic they are replaced before the list is read.
if (RTL) for (const el of document.querySelectorAll('body, body :not(svg, svg *)')) {
  for (const k of ['aria-label', 'title', 'placeholder']) if (el.hasAttribute(k)) el.setAttribute(k, T(el.getAttribute(k)));
  for (const node of el.childNodes) if (node.nodeType === 3 && node.data.trim()) node.data = node.data.replace(node.data.trim(), T(node.data.trim()));
}
put($('#lang'), [OTHER[1]]).lang = OTHER[0];

$('#filters').addEventListener('submit', (ev) => ev.preventDefault());
$('#filters').addEventListener('input', (ev) => {
  const { name, value } = ev.target;
  if (radar && name) set(MEANS[name] ? MEANS[name](value) : { [name]: value });
});
// The panel opens under its button, or as high as it must to fit. On a phone it is a sheet.
$('#fields').addEventListener('beforetoggle', () => {
  const at = $('#more-filters').getBoundingClientRect();
  $('#fields').style.setProperty('--top', `${Math.max(8, Math.min(at.bottom + 8, innerHeight - 440))}px`); $('#fields').style.setProperty('--left', `${RTL ? Math.max(at.right - 400, 16) : Math.min(at.left, innerWidth - 416)}px`);
});
$('#more-filters').addEventListener('click', () => $('#fields').togglePopover());
$('#fields').addEventListener('toggle', (ev) => { $('#more-filters').setAttribute('aria-expanded', ev.newState === 'open'); });
$('#sheet-show').addEventListener('click', () => { $('#fields').hidePopover(); $('.shelf').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }); });
$('#sheet-clear').addEventListener('click', clearFilters);
for (const id of ['#fresh', '#trust', '#stale']) $(id).addEventListener('click', () => radar && openPanel());
$('#mini').addEventListener('click', () => { if (!radar) return; set({ view: 'map' }, true); scrollTo(0, 0); });
$('#csv').addEventListener('click', () => radar && exportCsv());
$('#ics').addEventListener('click', () => radar && exportIcs());
document.addEventListener('visibilitychange', lookForNew);
calm.addEventListener('change', () => stage?.setCalm(calm.matches));
$('#clear').addEventListener('click', clearFilters);
$('#open-palette').addEventListener('click', openPalette);
$('#open-panel').addEventListener('click', () => radar && openPanel());
$('#lang').addEventListener('click', () => setLang(OTHER[0]));
$('#scrape').addEventListener('click', () => radar && scrapeNow());
addEventListener('hashchange', () => radar && readClip());
$('#palette-q').addEventListener('input', () => { pickAt = 0; drawPalette(); });
$('#palette-q').addEventListener('keydown', (ev) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
  if (step && options.length) { ev.preventDefault(); pickAt = (pickAt + step + options.length) % options.length; drawPalette(); }
  if (ev.key === 'Enter') { ev.preventDefault(); if ((ev.ctrlKey || ev.metaKey) && options[pickAt]?.e) showActions(options[pickAt].e); else choose(pickAt); }
  if (actionsFor && (ev.key === 'Escape' || (ev.key === 'Backspace' && !ev.target.value))) { ev.preventDefault(); showActions(null); }
});
$('#palette-more').addEventListener('click', () => options[pickAt]?.e && showActions(options[pickAt].e));
$('#palette-back').addEventListener('click', () => showActions(null));

/* ---------- keyboard, density, touch and pointer ---------- */

const SHORTCUTS = [['J', T`Next event`], ['K', T`Previous event`], ['Enter', T`Open the event`], ['F', T`Go to filters`], ['/', T`Search`], [T`1 to 6`, T`Switch view`], ['D', T`Compact or roomy rows`], ['T', T`Next theme`], ['D, W, M', T`Day, week or month, in Calendar`], ['Ctrl K', T`Jump to an event or command`], ['Ctrl Enter', T`More actions, in Ctrl K`], ['?', T`This list`], ['Esc', T`Close`]];
function openKeys() {
  const d = $('#keys');
  $('#panel').close();
  $('#palette').close();
  put(d, [h('header', null, h('h2', { id: 'keys-title', tabindex: '-1', autofocus: true }, T`Keyboard shortcuts`), closeButton(d)), h('dl', null, SHORTCUTS.map(([k, what]) => h('div', null, h('dt', null, h('kbd', null, k)), h('dd', null, what))))]);
  if (!d.open) d.showModal();
}

const isDense = () => document.documentElement.dataset.density === 'compact';
function setDensity(compact) {
  document.documentElement.dataset.density = compact ? 'compact' : 'roomy';
  const b = $('#density');
  b.setAttribute('aria-pressed', compact);
  b.querySelector('use').setAttribute('href', compact ? '#i-roomy' : '#i-dense');
}
function toggleDensity() {
  const before = placesOnScreen();
  setDensity(!isDense());
  store.set('density', isDense() ? 'compact' : 'roomy');
  morph(before);
}
setDensity(store.get('density') === 'compact');
$('#density').addEventListener('click', toggleDensity);

function walk(by) {
  const drawer = $('#drawer');
  if (drawer.open) {
    const at = shownNow.indexOf(byKey.get(new URLSearchParams(location.search).get('e')));
    const next = shownNow[at + by];
    if (at >= 0 && next) openEvent(next);
    return;
  }
  const all = [...document.querySelectorAll('#view :is([data-f^="ev-"], [data-f^="rank-"])')];
  if (!all.length) return;
  const at = all.indexOf(document.activeElement);
  const start = all.findIndex((b) => b.getBoundingClientRect().top > 130);
  const next = at < 0 ? all[Math.max(start, 0)] : all[Math.min(Math.max(at + by, 0), all.length - 1)];
  next.focus({ preventScroll: true });
  (next.closest('.ev, tr, .block') || next).scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
}

// On an Arabic keyboard J types ت, so the place of the key counts there.
const keyOf = (ev) => (!ARABIC.test(ev.key) ? ev.key : ev.code === 'Slash' ? (ev.shiftKey ? '?' : '/') : ev.code.replace(/^Key|^Digit/, '')).toLowerCase();
const ONE_KEY = {
  j: () => walk(1), k: () => walk(-1), d: toggleDensity, '?': openKeys,
  f: () => { $('#fields').showPopover(); $('#filters').elements.when.focus(); },
  t: () => nextTheme(),
};
addEventListener('keydown', (ev) => {
  if (!radar || ev.ctrlKey || ev.metaKey || ev.altKey || ev.target.closest('input:not([type=checkbox], [type=radio]), textarea, select')) return;
  const dialog = $('dialog:modal');
  const key = keyOf(ev);
  if (dialog && !(dialog.id === 'drawer' && (key === 'j' || key === 'k'))) return;
  if (state.view === 'calendar' && !dialog && { d: 1, w: 1, m: 1 }[key]) { ev.preventDefault(); setSpan({ d: 'day', w: 'week', m: 'month' }[key]); return; }
  const view = Object.keys(VIEWS)[+key - 1];
  if (!ONE_KEY[key] && !view) return;
  ev.preventDefault();
  if (view) set({ view }, state.view !== view); else ONE_KEY[key]();
});

// A short tick under the finger on touch screens that support it.
addEventListener('click', (ev) => { if (!mouse.matches && !calm.matches && navigator.userActivation?.hasBeenActive && ev.target.closest('button, label, .btn')) navigator.vibrate?.(8); });

// On a phone the drawer follows the finger, and leaves if thrown far or fast enough.
for (const d of document.querySelectorAll('.drawer')) {
  d.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' || !ev.target.closest('.drawer > header') || ev.target.closest('button')) return;
    const from = ev.clientX, began = ev.timeStamp;
    const follow = (e) => { d.style.translate = `${SIDE * Math.max(0, SIDE * (e.clientX - from))}px`; };
    const end = (e) => {
      removeEventListener('pointermove', follow); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      const by = SIDE * (e.clientX - from);
      d.style.translate = '';
      if (e.type === 'pointerup' && (by > 130 || (by > 40 && by / (e.timeStamp - began) > 0.6))) d.close();
      else if (by > 0) d.animate([{ translate: `${SIDE * by}px` }, { translate: '0px' }], { duration: 260, easing: EASE });
    };
    addEventListener('pointermove', follow); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
}

if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
addEventListener('offline', () => toast(T`No connection. The last list stays here.`, 5000));
addEventListener('online', () => toast(T`Back online`));

addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && keyOf(ev) === 'k') { ev.preventDefault(); openPalette(); }
  if (keyOf(ev) === '/' && !ev.ctrlKey && !ev.target.closest('input, textarea, select, dialog')) { ev.preventDefault(); $('#filters [name=q]').focus(); }
});
// Panels that stand beside the page are not modal, so Escape is theirs to handle: the pitch first, then the drawer.
addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || ev.defaultPrevented || $('dialog:modal') || $(':popover-open')) return;
  if ($('#dock').open && !folded) $('#dock').close(); else if ($('#drawer').open) $('#drawer').close();
});
$('#dock').addEventListener('close', () => { const kept = draft?.edited; draft = null; keepDrafts(); draftsMoved(); if (kept) toast(T`Draft kept in this browser`); });
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (ev) => { if (ev.target === d && d.matches(':modal')) d.close(); });
$('#drawer').addEventListener('close', (ev) => {
  if (ev.target.open) return;
  makeRoom(false);
  markOpen();
  // The list may have been redrawn while the drawer was open, so find the same button again.
  if (opener && (document.activeElement === document.body || ev.target.contains(document.activeElement))) $(`[data-f="${CSS.escape(opener)}"]`)?.focus({ preventScroll: true });
  if (leaving || ev.target.open || !new URLSearchParams(location.search).has('e')) return;
  if (history.state?.drawer) { leaving = true; history.back(); } else history.replaceState(null, '', urlFor(state));
});
sideBySide.addEventListener('change', () => { const d = $('#drawer'); if (d.open) { d.close(); makeRoom(false); syncDrawer(); } });
addEventListener('popstate', () => { leaving = false; if (radar) { readUrl(); syncDrawer(); } });

load().then(() => { if (radar) { readClip(); readShare(); } });
