
SAINO — ONE COMMIT IMPLEMENTATION GUIDE
========================================

परियोजना: Saino
Repository: gckamal678-prog/Saino
मुख्य फाइल: index.html
उद्देश्य: एपका मुख्य UI, Navigation र Module हरूलाई व्यवस्थित रूपमा जोड्ने।

यो README ले Saino को फाइल संरचना, प्रत्येक फाइलको जिम्मेवारी, परिवर्तन लागू गर्ने तरिका र परीक्षणको अवस्था स्पष्ट गर्छ।

१. मुख्य संरचना
---------------

Saino मा मुख्य HTML, JavaScript र CSS फाइलहरू अलग-अलग जिम्मेवारीअनुसार राखिएका छन्।

मुख्य फाइल:
- index.html

मुख्य JavaScript:
- assets/js/app.js
- assets/js/navigation.js
- assets/js/friends.js
- assets/js/feed-ui.js
- assets/js/feed-interactions.js
- assets/js/story-ui.js
- assets/js/profile-ui.js
- assets/js/settings-ui.js
- assets/js/group-management-ui.js
- assets/js/notifications-ui.js

Supabase सेवा:
- core/supabase-auth.js
- core/supabase-profile.js
- core/supabase-friends.js
- core/supabase-posts.js
- core/supabase-post-interactions.js
- core/supabase-messenger.js
- core/supabase-stories.js
- core/supabase-notification.js
- core/supabase-settings.js

मुख्य CSS:
- assets/css/app.css
- assets/css/navigation.css
- assets/css/friends.css
- assets/css/feed.css
- assets/css/story.css
- assets/css/profile.css
- assets/css/settings.css

२. फाइलहरूको जिम्मेवारी
-----------------------

index.html
- सबै CSS र JavaScript फाइल लोड गर्ने।
- Supabase Client जोड्ने।
- एपको मुख्य HTML संरचना उपलब्ध गराउने।

app.js
- Authentication lifecycle व्यवस्थापन।
- मुख्य Chat application shell।
- Login, Signup र Logout सम्बन्धी मुख्य प्रक्रिया।

navigation.js
- मुख्य पाँचवटा Navigation Tab व्यवस्थापन:
  Chat, Friend, Feed, Story र Profile।
- Tab परिवर्तन र Active अवस्था व्यवस्थापन।
- Public Profile खोल्ने र फर्कने प्रक्रिया।

friends.js
- Discover, My Friends र Requests UI।
- Friend request पठाउने, स्वीकार गर्ने र अस्वीकार गर्ने।
- Friend सूची र सम्बन्धित UI।

core/supabase-friends.js
- Friends सम्बन्धी Database Query र Supabase सेवा।

feed-ui.js
- Feed देखाउने।
- Post र Media प्रदर्शन।
- Post सम्बन्धी UI।

feed-interactions.js
- Like, Comment र Post interaction UI।

core/supabase-posts.js
- Post र Feed सम्बन्धी Database सेवा।

story-ui.js
- Story Page र Upload Modal।
- फोटो/भिडियो Preview।
- Story Viewer, Caption र Story सम्बन्धी UI।

core/supabase-stories.js
- Story Upload, Retrieval र Database/Storage सम्बन्धी सेवा।

profile-ui.js
- आफ्नो Profile को UI र व्यवस्थापन।

settings-ui.js
- Account, General, Notifications, Chat, Privacy, Security र About सम्बन्धी Settings UI।

group-management-ui.js
- Group व्यवस्थापन UI।

३. Navigation सम्बन्धी नियम
----------------------------

मुख्य Navigation मा पाँचवटा Tab मात्र रहनेछन्:

1. Chat
2. Friend
3. Feed
4. Story
5. Profile

Navigation को मुख्य UI र CSS:
- assets/js/navigation.js
- assets/css/navigation.css

अन्य Page ले आफ्नै छुट्टै Navigation Button बनाउनु हुँदैन।

प्रत्येक Module ले आफ्नो Page र Content मात्र व्यवस्थापन गर्नुपर्छ।

४. Settings संरचना
------------------

Settings भित्र निम्न विभागहरू रहनेछन्:

- Account
- General
- Notifications
- Chat
- Privacy
- Security
- About

Settings सम्बन्धी UI र Database सेवा छुट्टाछुट्टै जिम्मेवारीमा राखिनेछन्।

५. Story सम्बन्धी जानकारी
-------------------------

Story सुविधा निम्न फाइलसँग सम्बन्धित छ:

- assets/js/story-ui.js
- assets/css/story.css
- core/supabase-stories.js

Story मा फोटो/भिडियो Upload, Caption, Preview र Story Viewing सम्बन्धी सुविधा छन्।

फोटोमा Music थप्ने विकल्प पनि Story UI मा समावेश छ।

Story सुविधा पूर्ण रूपमा काम गरिरहेको छ भन्ने निष्कर्ष निकाल्न वास्तविक Browser, Supabase Database र Storage मा परीक्षण गर्नुपर्छ।

६. CSS व्यवस्थापन
-----------------

प्रत्येक Module को आफ्नै CSS फाइल प्रयोग गर्ने।

उदाहरण:
- Navigation को CSS navigation.css मा।
- Story को CSS story.css मा।
- Feed को CSS feed.css मा।
- Profile को CSS profile.css मा।
- Settings को CSS settings.css मा।

कुनै Module को सामान्य डिजाइन परिवर्तन गर्न app.css मा अनावश्यक रूपमा अर्को Module को CSS नराख्ने।

index.html मा आवश्यक CSS Link जोडिएको हुनुपर्छ।

७. परिवर्तन लागू गर्ने प्रक्रिया
-------------------------------

यदि कुनै ZIP Package वा Replacement Package उपलब्ध गराइएको छ भने:

1. Package भित्रका फाइल र Folder जाँच गर्ने।
2. Repository मा रहेका पुराना फाइलसँग Path मिलाउने।
3. नयाँ फाइलको उद्देश्य र प्रभाव बुझ्ने।
4. पुराना फाइललाई आवश्यकताअनुसार Replace गर्ने।
5. नयाँ फाइल भए सही Folder मा Add गर्ने।
6. अनावश्यक फाइल Delete नगर्ने।
7. सबै परिवर्तन जाँच गरेपछि एउटै Commit गर्ने।

ध्यान दिनुहोस्:
Package मा नभएका फाइललाई अनुमान गरेर Replace वा Delete नगर्नुहोस्।

८. परीक्षण प्रक्रिया
-------------------

Commit पछि निम्न परीक्षण गर्नुपर्छ:

- एप खुल्छ कि खुल्दैन।
- Login र Signup चल्छ कि चल्दैन।
- पाँचवटै Navigation Tab खुल्छन् कि खुल्दैनन्।
- Friend Request पठाउन र स्वीकार गर्न मिल्छ कि मिल्दैन।
- Feed मा Post र Photo देखिन्छ कि देखिँदैन।
- Story Upload र Preview चल्छ कि चल्दैन।
- Profile र Settings खुल्छन् कि खुल्दैनन्।
- Chat र Supabase Realtime काम गर्छ कि गर्दैन।
- Mobile Browser मा Layout मिल्छ कि मिल्दैन।

JavaScript Syntax Check सफल हुनु मात्रले एपको सम्पूर्ण सुविधा सही चलेको प्रमाणित गर्दैन।

Browser Runtime, Supabase Database, Storage र वास्तविक Mobile परीक्षण अलग-अलग गर्नुपर्छ।

९. महत्त्वपूर्ण विकास नियम
-------------------------

- एउटै काम दुईवटा फाइलमा दोहोर्‍याएर नराख्ने।
- प्रत्येक फाइलको जिम्मेवारी स्पष्ट राख्ने।
- पुरानो काम गरिरहेको सुविधा अनावश्यक रूपमा नहटाउने।
- Supabase Database र UI बीचको सम्बन्ध जाँचेर मात्र परिवर्तन गर्ने।
- वास्तविक Source Code नहेरी Replacement Code नदिने।
- एउटा फाइल वा एउटा स्पष्ट काम पूरा गरेपछि Commit Verification गर्ने।
- परीक्षण नगरेको सुविधालाई सफल भएको दाबी नगर्ने।

१०. अन्तिम उद्देश्य
-------------------

Saino लाई व्यवस्थित, सुरक्षित, छिटो र वास्तविक प्रयोगका लागि तयार Social Networking Application बनाउने।

यसका लागि UI, JavaScript Modules, Supabase Services, Database र Storage बीचको सम्बन्ध स्पष्ट र भरपर्दो हुनुपर्छ।

यो README परियोजनाको संरचना र विकास प्रक्रिया बुझाउने दस्तावेज हो। यसले आफैँ कुनै सुविधा परीक्षण भएको वा पूर्ण रूपमा तयार भएको प्रमाणित गर्दैन।
