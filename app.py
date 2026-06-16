import os
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

CACHE_EXPIRATION_SECONDS = 600  # 10 minutes
feed_cache = {
    "data": None,
    "last_updated": 0
}

NAMESPACES = {'atom': 'http://www.w3.org/2005/Atom'}

def strip_html_tags(html_str):
    # Strip HTML tags
    text = re.sub(r'<[^>]+>', '', html_str)
    # Decode XML/HTML entities
    entities = {
        '&nbsp;': ' ',
        '&lt;': '<',
        '&gt;': '>',
        '&amp;': '&',
        '&quot;': '"',
        '&#39;': "'",
        '&apos;': "'"
    }
    for ent, char in entities.items():
        text = text.replace(ent, char)
    # Normalize whitespaces
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def parse_html_content(content_html):
    """
    Parses Google Cloud release notes content HTML.
    Each day's entry lists updates prefixed with <h3>[Type]</h3>.
    We split by <h3> to extract individual updates.
    """
    updates = []
    
    # Split content by <h3> tags, keeping the delimiters in the list
    parts = re.split(r'(<h3>.*?</h3>)', content_html)
    
    current_type = None
    for part in parts:
        part = part.strip()
        if not part:
            continue
        
        # Check if this part is a header like <h3>Feature</h3>
        header_match = re.match(r'<h3>(.*?)</h3>', part, re.IGNORECASE)
        if header_match:
            current_type = header_match.group(1).strip()
        else:
            # This is the body content following the header
            update_type = current_type if current_type else "Update"
            
            # Format text content for plain text preview (tweeting)
            text_content = strip_html_tags(part)
            
            updates.append({
                "type": update_type,
                "html": part,
                "text": text_content
            })
            
    return updates

def parse_xml_feed(xml_data):
    """
    Parses the Atom XML feed data and returns a list of granular updates.
    """
    root = ET.fromstring(xml_data)
    parsed_entries = []
    
    for entry in root.findall('atom:entry', NAMESPACES):
        title = entry.find('atom:title', NAMESPACES)
        updated = entry.find('atom:updated', NAMESPACES)
        link = entry.find('atom:link[@rel="alternate"]', NAMESPACES)
        if link is None:
            link = entry.find('atom:link', NAMESPACES)
            
        content = entry.find('atom:content', NAMESPACES)
        
        title_text = title.text if title is not None else ""
        updated_text = updated.text if updated is not None else ""
        link_href = link.attrib.get('href', '') if link is not None else ""
        content_html = content.text if content is not None else ""
        
        # Parse individual sub-updates inside the daily HTML content
        sub_updates = parse_html_content(content_html)
        
        for index, sub in enumerate(sub_updates):
            # Form a unique ID
            unique_id = f"{updated_text.split('T')[0]}_{sub['type']}_{index}".lower()
            parsed_entries.append({
                "id": unique_id,
                "date": title_text,
                "timestamp": updated_text,
                "type": sub["type"],
                "html": sub["html"],
                "text": sub["text"],
                "link": link_href
            })
            
    return parsed_entries

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = time.time()
    
    # Check cache
    if not force_refresh and feed_cache["data"] is not None and (now - feed_cache["last_updated"]) < CACHE_EXPIRATION_SECONDS:
        return jsonify({
            "status": "success",
            "source": "cache",
            "last_updated": int(feed_cache["last_updated"]),
            "releases": feed_cache["data"]
        })
        
    # Fetch from source
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    try:
        req = urllib.request.Request(
            url,
            headers={'User-Agent': 'Mozilla/5.0 (BigQuery Release Notes Viewer)'}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_data = response.read()
            
        data = parse_xml_feed(xml_data)
        feed_cache["data"] = data
        feed_cache["last_updated"] = now
        
        return jsonify({
            "status": "success",
            "source": "network",
            "last_updated": int(now),
            "releases": data
        })
    except Exception as e:
        # Fallback to cache if feed fetching fails
        if feed_cache["data"] is not None:
            return jsonify({
                "status": "success",
                "source": "cache_fallback",
                "last_updated": int(feed_cache["last_updated"]),
                "releases": feed_cache["data"],
                "error": str(e)
            })
        return jsonify({
            "status": "error",
            "message": f"Failed to fetch release notes: {str(e)}"
        }), 500

if __name__ == '__main__':
    # Run the server locally on port 5000
    app.run(debug=True, host='127.0.0.1', port=5000)
