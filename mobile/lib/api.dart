import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Set at build time: flutter run --dart-define=API_URL=https://api.yourdomain.co.ke/api
const String kApiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:4000/api');

class ApiException implements Exception {
  final int status;
  final String message;
  ApiException(this.status, this.message);
  @override
  String toString() => message;
}

class Session {
  final String token;
  final Map<String, dynamic> user;
  final Map<String, dynamic>? school;
  Session(this.token, this.user, this.school);

  String get role => user['role'] as String;
  String get name => user['name'] as String;
  String get schoolName => (school?['name'] as String?) ?? 'Kilelo';
  bool get isStaff => const ['ADMIN', 'PRINCIPAL', 'TEACHER', 'BURSAR', 'SUPER_ADMIN'].contains(role);

  Map<String, dynamic> toJson() => {'token': token, 'user': user, 'school': school};
  static Session fromJson(Map<String, dynamic> j) =>
      Session(j['token'] as String, Map<String, dynamic>.from(j['user'] as Map), j['school'] == null ? null : Map<String, dynamic>.from(j['school'] as Map));
}

class Api {
  Api._();
  static final Api instance = Api._();
  Session? session;

  Future<Session?> restore() async {
    final p = await SharedPreferences.getInstance();
    final raw = p.getString('session');
    if (raw == null) return null;
    session = Session.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    return session;
  }

  Future<Session> login(String identifier, String password, {String? schoolCode}) async {
    final data = await post('/auth/login', {
      'identifier': identifier.trim(),
      'password': password,
      if (schoolCode != null && schoolCode.trim().isNotEmpty) 'schoolCode': schoolCode.trim().toLowerCase(),
    });
    session = Session(data['token'] as String, Map<String, dynamic>.from(data['user'] as Map),
        data['school'] == null ? null : Map<String, dynamic>.from(data['school'] as Map));
    final p = await SharedPreferences.getInstance();
    await p.setString('session', jsonEncode(session!.toJson()));
    return session!;
  }

  Future<void> logout() async {
    session = null;
    final p = await SharedPreferences.getInstance();
    await p.clear();
  }

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (session != null) 'Authorization': 'Bearer ${session!.token}',
      };

  dynamic _handle(http.Response r) {
    final body = r.body.isEmpty ? null : jsonDecode(r.body);
    if (r.statusCode >= 400) {
      var msg = 'Request failed (${r.statusCode})';
      if (body is Map) {
        final errors = body['errors'];
        if (errors is List && errors.isNotEmpty) {
          msg = errors.map((e) => '${e['path']}: ${e['message']}').join(', ');
        } else if (body['message'] != null) {
          msg = body['message'] is List ? (body['message'] as List).join(', ') : body['message'].toString();
        }
      }
      throw ApiException(r.statusCode, msg);
    }
    return body;
  }

  Future<dynamic> get(String path) async =>
      _handle(await http.get(Uri.parse('$kApiUrl$path'), headers: _headers).timeout(const Duration(seconds: 25)));

  Future<dynamic> post(String path, [Object? body]) async => _handle(await http
      .post(Uri.parse('$kApiUrl$path'), headers: _headers, body: jsonEncode(body ?? {}))
      .timeout(const Duration(seconds: 25)));

  /// Authenticated URL for PDFs (the API accepts ?token=).
  Uri fileUrl(String path) => Uri.parse('$kApiUrl$path${path.contains('?') ? '&' : '?'}token=${session?.token ?? ''}');
}

String kes(num? n) {
  final v = (n ?? 0).round();
  final s = v.abs().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ',');
  return 'KES ${v < 0 ? '-' : ''}$s';
}

String todayKE() => DateTime.now().toUtc().add(const Duration(hours: 3)).toIso8601String().substring(0, 10);
