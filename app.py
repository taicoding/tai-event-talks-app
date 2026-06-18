import urllib.request
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request
import time
import os

app = Flask(__name__)

# Feed configuration
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_DURATION = 300  # Cache for 5 minutes in memory

# Simple in-memory cache
cache = {
    "data": None,
    "last_fetched": 0
}

def normalize_links(soup):
    """
    Ensures all links in the BeautifulSoup object are absolute and open in a new tab.
    """
    for link in soup.find_all('a'):
        href = link.get('href', '')
        if href.startswith('/'):
            link['href'] = f"https://cloud.google.com{href}"
        elif href.startswith('docs.cloud.google.com'):
            link['href'] = f"https://{href}"
        
        # Open links in new window
        link['target'] = '_blank'
        link['rel'] = 'noopener noreferrer'
        
        # Add visual classes
        link['class'] = link.get('class', []) + ['text-accent', 'hover:underline', 'transition-all']

def parse_feed():
    """
    Fetches the Atom feed, parses entries, splits individual updates by <h3> headers,
    and returns a list of formatted updates.
    """
    req = urllib.request.Request(
        FEED_URL, 
        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Antigravity/1.0'}
    )
    
    with urllib.request.urlopen(req) as response:
        xml_data = response.read()
        
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    updates = []
    
    for entry in root.findall('atom:entry', ns):
        date_title = entry.find('atom:title', ns).text
        updated_raw = entry.find('atom:updated', ns).text
        
        link_elem = entry.find('atom:link', ns)
        entry_link = link_elem.attrib.get('href') if link_elem is not None else ""
        
        content_elem = entry.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        # Parse content HTML with BeautifulSoup to segment by <h3> headers
        soup = BeautifulSoup(content_html, 'html.parser')
        
        current_type = None
        current_elements = []
        
        # Helper to push a parsed update to list
        def add_update(type_name, elements):
            if not elements:
                return
            # Create a new mini soup to extract text/html clean
            item_soup = BeautifulSoup("", 'html.parser')
            for el in elements:
                item_soup.append(el)
            
            # Normalize links in this sub-section
            normalize_links(item_soup)
            
            # Extract plain text snippet for tweeting (up to 200 chars)
            plain_text = item_soup.get_text().strip()
            # Clean up whitespace
            plain_text = " ".join(plain_text.split())
            
            updates.append({
                "date": date_title,
                "updated_iso": updated_raw,
                "entry_link": entry_link,
                "type": type_name or "Update",
                "content_html": str(item_soup),
                "summary_text": plain_text
            })

        for element in soup.contents:
            if element.name == 'h3':
                # Save previous update block before starting a new one
                if current_type is not None:
                    add_update(current_type, current_elements)
                current_type = element.get_text().strip()
                current_elements = []
            else:
                current_elements.append(element)
                
        # Add last remaining update block
        if current_type is not None or current_elements:
            add_update(current_type, current_elements)
            
    return updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = time.time()
    
    # Check cache
    if force_refresh or not cache["data"] or (now - cache["last_fetched"] > CACHE_DURATION):
        try:
            cache["data"] = parse_feed()
            cache["last_fetched"] = now
            status = "fresh"
        except Exception as e:
            # If fetch fails but we have cached data, fallback to cache
            if cache["data"]:
                status = f"error-fallback ({str(e)})"
            else:
                return jsonify({"error": f"Failed to fetch feed: {str(e)}"}), 500
    else:
        status = "cached"
        
    return jsonify({
        "status": status,
        "last_updated": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(cache["last_fetched"])),
        "updates": cache["data"]
    })

if __name__ == '__main__':
    # Run server locally on port 5000
    app.run(debug=True, host='127.0.0.1', port=5000)
