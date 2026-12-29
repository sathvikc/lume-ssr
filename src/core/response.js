// Validate before creating a stream, which may attach listeners or start work.
export function validateHtmlResponse(responseInit, name) {
    const headers = new Headers(responseInit.headers);
    if (!headers.has('content-type')) headers.set('content-type', 'text/html; charset=utf-8');
    // Normalize once, then enforce the Fetch status and reason-phrase
    // rules even on hosts whose native constructor is more permissive.
    // Fetch dictionary fields may be inherited or non-enumerable, as on Response.
    const validated = new Response(null, {
        headers, status: responseInit.status, statusText: responseInit.statusText
    });
    if (validated.status < 200 || validated.status > 599) {
        throw new RangeError(name + ' status must be between 200 and 599');
    }
    if (/[^\x09\x20-\x7e\x80-\xff]/.test(validated.statusText)) {
        throw new TypeError(name + ' statusText must be a valid HTTP reason phrase');
    }
    if ([204, 205, 304].includes(validated.status)) {
        throw new TypeError(name + ' requires a status that permits a body; use new Response(null, init)');
    }
    return validated;
}

export function responseWithBody(body, validated) {
    try {
        return new Response(body, {
            status: validated.status, statusText: validated.statusText, headers: validated.headers
        });
    } catch (error) {
        body.cancel().catch(() => {});
        throw error;
    }
}
