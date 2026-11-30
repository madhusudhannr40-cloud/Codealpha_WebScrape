from urllib.parse import urlparse
import scrapy


class WebScrapeSpider(scrapy.Spider):
    """
    Scrapy spider for ethical, same-domain recursive crawling.
    Respects robots.txt (ROBOTSTXT_OBEY = True) and configurable download delays.
    """

    name = "webscrape_spider"
    custom_settings = {
        "ROBOTSTXT_OBEY": True,
        "DOWNLOAD_DELAY": 0.75,
        "CONCURRENT_REQUESTS": 4,
        "CLOSESPIDER_PAGECOUNT": 25,
        "DEPTH_LIMIT": 2,
    }

    def __init__(self, start_url: str, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.start_urls = [start_url]
        self.allowed_domains = [urlparse(start_url).hostname or ""]

    def parse(self, response):
        title = response.css("title::text").get()
        yield {
            "record_type": "metadata",
            "source_url": response.url,
            "title": title.strip() if title else None,
        }

        for idx, heading in enumerate(response.css("h1, h2, h3"), start=1):
            text = " ".join(heading.css("::text").getall()).strip()
            if text:
                yield {
                    "record_type": "heading",
                    "source_url": response.url,
                    "heading_level": heading.root.tag.upper(),
                    "heading_text": text,
                    "position": idx,
                }

        for href in response.css("a::attr(href)").getall():
            next_url = response.urljoin(href)
            if urlparse(next_url).hostname in self.allowed_domains:
                yield response.follow(next_url, callback=self.parse)
