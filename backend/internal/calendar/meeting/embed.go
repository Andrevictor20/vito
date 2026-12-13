package meeting

import (
	_ "embed"
	"strings"
)

//go:embed templates/meeting_page.html
var meetingPageHTMLRaw string

//go:embed templates/meeting_page.css
var meetingPageCSS string

//go:embed templates/meeting_page.js
var meetingPageJS string

var meetingPageHTMLTemplate = strings.NewReplacer(
	"/*VITO_MEETING_CSS*/", meetingPageCSS,
	"/*VITO_MEETING_JS*/", meetingPageJS,
).Replace(meetingPageHTMLRaw)
