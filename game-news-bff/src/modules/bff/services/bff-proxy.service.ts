import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

@Injectable()
export class BffProxyService {
  private readonly logger = new Logger(
    BffProxyService.name,
  );

  private readonly authApiUrl: string;

  private readonly internalSecret: string;

  constructor(
    private readonly configService: ConfigService,
  ) {
    this.authApiUrl =
      this.configService.getOrThrow<string>(
        'AUTH_API_URL',
      );

    this.internalSecret =
      this.configService.getOrThrow<string>(
        'BFF_INTERNAL_SECRET',
      );

    this.logger.log(
      `BFF Proxy initialized: ${this.authApiUrl}`,
    );

    this.logger.debug(
      `[INIT] ${JSON.stringify({
        hasAuthApiUrl: Boolean(this.authApiUrl),
        hasInternalSecret: Boolean(this.internalSecret),
      })}`,
    );
  }

  // =====================================================
  // RESPONSE INSPECTOR
  // =====================================================

  private inspectResponse(
    label: string,
    response: unknown,
  ): void {
    const data = response as any;

    this.logger.debug(
      `${label}: ${JSON.stringify({
        isUndefined: response === undefined,
        isNull: response === null,
        type: typeof response,
        isArray: Array.isArray(response),

        keys:
          response &&
          typeof response === 'object'
            ? Object.keys(response)
            : [],

        hasData:
          response !== null &&
          typeof response === 'object' &&
          Object.prototype.hasOwnProperty.call(
            response,
            'data',
          ),

        hasItems: Array.isArray(data?.data?.items),

        itemsLength: data?.data?.items?.length,

        statusCode: data?.statusCode,

        message: data?.message,

        path: data?.path,
      })}`,
    );
  }

  // =====================================================
  // HTTP REQUEST
  // =====================================================

  async request<T = any>(
    path: string,
    method: string,
    body?: unknown,
    accessToken?: string,
    extraHeaders?: Record<string, string>,
  ): Promise<T> {
    const requestId = `${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    // ===================================================
    // 1. BUILD TARGET URL
    // ===================================================

    const baseUrl = this.authApiUrl.replace(/\/+$/, '');

    const normalizedPath = path.startsWith('/')
      ? path
      : `/${path}`;

    const targetUrl = `${baseUrl}${normalizedPath}`;

    const isBuffer = Buffer.isBuffer(body);

    this.logger.log(
      `[${requestId}] ========== AUTH API REQUEST START ==========`,
    );

    // ===================================================
    // 2. REQUEST INFORMATION
    // ===================================================

    this.logger.debug(
      `[${requestId}] REQUEST INFO: ${JSON.stringify({
        method,
        url: targetUrl,
        path: normalizedPath,
        hasBody: body !== undefined,
        bodyType: typeof body,
        isBuffer,
        bodySize: isBuffer ? body.length : undefined,

        hasAccessToken: Boolean(accessToken),

        extraHeaderNames: Object.keys(
          extraHeaders ?? {},
        ),
      })}`,
    );

    // ===================================================
    // 3. BUILD HEADERS
    // ===================================================

    const headers: Record<string, string> = {
      'x-internal-service-key': this.internalSecret,
      ...extraHeaders,
    };

    const hasHeader = (name: string): boolean =>
      Object.keys(headers).some(
        (key) => key.toLowerCase() === name.toLowerCase(),
      );

    // JSON content type.
    if (
      body !== undefined &&
      !isBuffer &&
      !hasHeader('content-type')
    ) {
      headers['Content-Type'] = 'application/json';
    }

    // Chỉ thêm Authorization khi có access token.
    if (
      accessToken &&
      !hasHeader('authorization')
    ) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    // ===================================================
    // 4. AUTHORIZATION INSPECTOR
    // ===================================================

    const authorizationHeader =
      Object.entries(headers).find(
        ([key]) => key.toLowerCase() === 'authorization',
      )?.[1];

    this.logger.debug(
      `[${requestId}] AUTHORIZATION CHECK: ${JSON.stringify({
        hasAccessToken: Boolean(accessToken),

        hasAuthorizationHeader: Boolean(
          authorizationHeader,
        ),

        isBearerToken:
          authorizationHeader?.startsWith('Bearer ') ??
          false,

        hasInternalSecret: Boolean(
          headers['x-internal-service-key'],
        ),

        contentType:
          Object.entries(headers).find(
            ([key]) =>
              key.toLowerCase() === 'content-type',
          )?.[1] ?? null,

        headerNames: Object.keys(headers),
      })}`,
    );

    // ===================================================
    // 5. BUILD REQUEST BODY
    // ===================================================

    let requestBody: BodyInit | undefined;

    if (body !== undefined) {
      if (isBuffer) {
        // Multipart: giữ nguyên raw bytes.
        requestBody = body as unknown as BodyInit;
      } else {
        // JSON: serialize object.
        requestBody = JSON.stringify(body);
      }
    }

    // ===================================================
    // 6. FETCH AUTH API
    // ===================================================

    let response: Response;

    try {
      response = await fetch(targetUrl, {
        method: method.toUpperCase(),
        headers,
        body: requestBody,
        signal: AbortSignal.timeout(15000),
      });
    } catch (error: unknown) {
      this.logger.error(
        `[${requestId}] FETCH FAILED: ${JSON.stringify({
          message:
            error instanceof Error
              ? error.message
              : String(error),

          name:
            error instanceof Error
              ? error.name
              : 'UnknownError',

          url: targetUrl,

          method,
        })}`,
      );

      this.logger.error(
        error instanceof Error
          ? error.stack
          : undefined,
      );

      throw new InternalServerErrorException(
        'Không thể kết nối Auth API',
      );
    }

    // ===================================================
    // 7. HTTP RESPONSE INFORMATION
    // ===================================================

    this.logger.log(
      `[${requestId}] AUTH API HTTP RESPONSE: ${response.status} ${response.statusText}`,
    );

    this.logger.debug(
      `[${requestId}] HTTP RESPONSE INFO: ${JSON.stringify({
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        contentType: response.headers.get('content-type'),
        requestMethod: method,
        requestPath: normalizedPath,
      })}`,
    );

    // ===================================================
    // 8. READ RESPONSE BODY
    // ===================================================

    const responseText = await response.text();

    let responseData: unknown = null;

    if (responseText) {
      try {
        responseData = JSON.parse(responseText);
      } catch {
        responseData = {
          message: responseText,
        };
      }
    }

    this.inspectResponse(
      `[${requestId}] AUTH API RESPONSE`,
      responseData,
    );

    // ===================================================
    // 9. HANDLE ERROR RESPONSE
    // ===================================================

    if (!response.ok) {
      const errorData = responseData ?? {
        message: 'Auth API request failed',
      };

      this.logger.error(
        `[${requestId}] AUTH API ERROR: ${JSON.stringify({
          status: response.status,

          statusText: response.statusText,

          method,

          path: normalizedPath,

          hasAccessToken: Boolean(accessToken),

          hasAuthorizationHeader: Boolean(
            authorizationHeader,
          ),

          responseKeys:
            errorData &&
            typeof errorData === 'object'
              ? Object.keys(errorData)
              : [],

          responseMessage:
            (errorData as any)?.message ?? null,

          responsePath:
            (errorData as any)?.path ?? null,
        })}`,
      );

      throw new HttpException(
        errorData,
        response.status,
      );
    }

    // ===================================================
    // 10. SUCCESS RESPONSE
    // ===================================================

    this.inspectResponse(
      `[${requestId}] FINAL PROXY RESPONSE`,
      responseData,
    );

    this.logger.log(
      `[${requestId}] AUTH API REQUEST SUCCESS`,
    );

    this.logger.log(
      `[${requestId}] ========== AUTH API REQUEST END ==========`,
    );

    return responseData as T;
  }
}