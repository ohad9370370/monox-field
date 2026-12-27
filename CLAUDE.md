# מונוקס — מערכת ניהול שטח (המערכת האמיתית)

התוכנית: `../Monox_tasks/docs/תוכנית-בנייה.md`. האפיון: `../Monox_tasks/docs/איפיון-מערכת.md`.
הדמו (`../Monox_tasks`) הוא מקור ההתנהגות — **לא** מעתיקים ממנו את האבטחה.

## אין התקנות

אין `npm install`, אין CLI של Firebase, אין שלב בנייה. מה שיש: דפדפן, `git`, `node`.
- קוד: HTML + מודולי JS שהדפדפן מריץ ישירות. Firebase נטען מ-CDN.
- שרת: Firebase Auth + Firestore + `firestore.rules` (מודבק ידנית לקונסולה).
- אירוח: GitHub Pages.

## פקודות

```bash
node --test          # בדיקות הליבה
node serve.mjs       # http://localhost:8080
```

## כללים

- `core.js` טהור: בלי DOM ובלי Firebase. כל חישוב עסקי נכנס לשם, עם בדיקה ב-`core.test.js`.
- כל ערך מהנתונים שנכנס ל-HTML עובר `esc()`.
- הרשאה נאכפת ב-`firestore.rules`. בדיקה בלקוח היא נוחות בלבד, לא אבטחה.
- RTL: ערכים לוגיים בלבד (`margin-inline`, `text-align: start`).
