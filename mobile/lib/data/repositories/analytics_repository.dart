import '../../core/api/api_client.dart';
import '../models/analytics.dart';

/// `GET /api/analytics` (§5.10).
class AnalyticsRepository {
  AnalyticsRepository({required this.client});

  final ApiClient client;

  Future<AnalyticsResponse> fetchAnalytics() async {
    final data = await client.getJson('/api/analytics');
    return AnalyticsResponse.fromJson(data);
  }
}
