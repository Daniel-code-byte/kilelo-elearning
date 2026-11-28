# Kilelo mobile (Flutter)

One app for **parents** (results, trends, fee balance, M-Pesa STK push, receipts), **students** (lessons, quizzes, results) and **teachers** (offline mark entry and attendance with automatic sync).

## First run
```bash
cd mobile
flutter create . --org ke.kilelo --project-name kilelo   # generates android/ios folders, keeps lib/
flutter pub get
flutter run --dart-define=API_URL=http://10.0.2.2:4000/api   # Android emulator → your PC
```
On a real phone use your PC's LAN IP (e.g. `http://192.168.1.20:4000/api`) or your live server URL.

## Android settings after `flutter create`
In `android/app/src/main/AndroidManifest.xml`:
- add `<uses-permission android:name="android.permission.INTERNET"/>` above `<application>` (release builds need it)
- while testing over plain `http://`, add `android:usesCleartextTraffic="true"` to `<application>`
- for opening PDFs/links on Android 11+, add inside `<manifest>`:
```xml
<queries>
  <intent><action android:name="android.intent.action.VIEW" /><data android:scheme="https" /></intent>
  <intent><action android:name="android.intent.action.VIEW" /><data android:scheme="http" /></intent>
</queries>
```

## Release
```bash
flutter build appbundle --dart-define=API_URL=https://api.yourdomain.co.ke/api
```

## Offline sync (teachers)
- First login downloads classes, streams, subjects, students and this term's exams.
- Marks and attendance are saved on the phone first, then pushed to `/api/sync/push`.
- Sync runs on open, when the app returns to the foreground, after every save, and on pull-to-refresh.
- Conflicts: the newest edit wins (by timestamp).
