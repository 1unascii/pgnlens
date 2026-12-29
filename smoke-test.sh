#!/bin/bash
# Smoke test — run after deploy to verify production is working.
# Usage: ./smoke-test.sh

URL="https://pgnlens.com"
PASSED=0
FAILED=0

echo "=== Smoke Testing $URL ==="

check() {
    if [ $1 -eq 0 ]; then
        echo "  ✓ $2"
        PASSED=$((PASSED + 1))
    else
        echo "  ✗ $2"
        FAILED=$((FAILED + 1))
    fi
}

# Homepage loads
curl -sf "$URL/" > /dev/null
check $? "Homepage loads"

# API responds, and refuses games to anyone not logged in (401)
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$URL/api/games/")
[ "$STATUS" = "401" ]
check $? "Games API responds and needs a login (got $STATUS)"

# Registration endpoint exists (405 = Method Not Allowed for GET, which is correct)
STATUS=$(curl -sf -o /dev/null -w "%{http_code}" "$URL/api/auth/registration/")
[ "$STATUS" = "405" ]
check $? "Registration endpoint exists (got $STATUS)"

# Static assets load
curl -sf "$URL/data/eco.json" > /dev/null
check $? "ECO data loads"

curl -sf "$URL/static/assets/" > /dev/null 2>&1
# Just check any CSS/JS file loads — grab filename from index.html
JS_FILE=$(curl -sf "$URL/" | grep -o 'assets/index-[^"]*\.js' | head -1)
if [ -n "$JS_FILE" ]; then
    curl -sf "$URL/static/$JS_FILE" > /dev/null
    check $? "JS bundle loads ($JS_FILE)"
else
    echo "  ⊘ Could not find JS bundle filename (OK if SPA)"
fi

# Sound files accessible (our own sounds; a missing file would get the app's HTML, so check the type)
TYPE=$(curl -sf -o /dev/null -w "%{content_type}" "$URL/sound/pgnlens/Move.mp3")
case "$TYPE" in audio/*) true ;; *) false ;; esac
check $? "Sound files accessible ($TYPE)"

# Stockfish's GPL license is served next to the engine (the Credits page links it)
curl -sf "$URL/static/stockfish/Copying.txt" | grep -q "GNU GENERAL PUBLIC LICENSE"
check $? "Stockfish license served"

# Piece images accessible
curl -sf "$URL/piece/cburnett/wK.svg" > /dev/null 2>&1
check $? "Piece images accessible"

echo ""
echo "=== Results: $PASSED passed, $FAILED failed ==="

if [ -n "$RESEND_API_KEY" ]; then
    if [ $FAILED -gt 0 ]; then
        # Send alert immediately on failure
        curl -s -X POST https://api.resend.com/emails \
            -H "Authorization: Bearer $RESEND_API_KEY" \
            -H "Content-Type: application/json" \
            -d "{\"from\":\"noreply@pgnlens.com\",\"to\":\"josephearlweiner83@gmail.com\",\"subject\":\"PGNLens smoke test FAILED\",\"text\":\"$FAILED of $((PASSED + FAILED)) checks failed. SSH into the server and check.\"}" > /dev/null
    else
        # Send daily "all clear" at 8am (check if current hour is 08)
        HOUR=$(date +%H)
        MINUTE=$(date +%M)
        if [ "$HOUR" = "08" ] && [ "$MINUTE" -lt "15" ]; then
            curl -s -X POST https://api.resend.com/emails \
                -H "Authorization: Bearer $RESEND_API_KEY" \
                -H "Content-Type: application/json" \
                -d "{\"from\":\"noreply@pgnlens.com\",\"to\":\"josephearlweiner83@gmail.com\",\"subject\":\"PGNLens daily status: all clear\",\"text\":\"All $PASSED checks passed. Everything is running.\"}" > /dev/null
        fi
    fi
fi

if [ $FAILED -gt 0 ]; then
    exit 1
fi
