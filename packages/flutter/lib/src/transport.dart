import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

class FlowRequest {
  const FlowRequest(this.url, this.headers, {this.body, required this.timeout});

  final String url;
  final Map<String, String> headers;
  final String? body;
  final Duration timeout;
}

/// [body] is null when the answer is too large.
class FlowAnswer {
  const FlowAnswer(this.status, {this.body, this.etag});

  final int status;
  final String? body;
  final String? etag;
}

/// Sends one request. Throws when there is no answer in time.
typedef Transport = Future<FlowAnswer> Function(FlowRequest request);

Future<FlowAnswer> sendRequest(FlowRequest request) async {
  final client = HttpClient();
  Future<FlowAnswer> ask() async {
    final sending = await client.openUrl(request.body == null ? 'GET' : 'POST', Uri.parse(request.url));
    request.headers.forEach(sending.headers.set);
    if (request.body case final body?) {
      final bytes = utf8.encode(body);
      sending.contentLength = bytes.length;
      sending.add(bytes);
    }
    final answer = await sending.close();
    final ok = answer.statusCode >= 200 && answer.statusCode < 300;
    final bytes = ok ? await readBytes(answer, 5000000) : null;
    return FlowAnswer(
      answer.statusCode,
      body: bytes == null ? null : utf8.decode(bytes, allowMalformed: true),
      etag: answer.headers.value(HttpHeaders.etagHeader),
    );
  }

  try {
    return await ask().timeout(request.timeout);
  } finally {
    // Also cuts off a request nobody waits for any more.
    client.close(force: true);
  }
}

/// Null when there is more than [most].
Future<Uint8List?> readBytes(Stream<List<int>> stream, int most) async {
  final out = BytesBuilder(copy: false);
  await for (final part in stream) {
    out.add(part);
    if (out.length > most) return null;
  }
  return out.takeBytes();
}
