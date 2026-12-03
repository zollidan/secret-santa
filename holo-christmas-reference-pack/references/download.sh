#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"
mkdir -p 02-external
fetch() {
  local name="$1" url="$2"
  if curl --fail --location --retry 1 --connect-timeout 12 --max-time 60 "$url" -o "02-external/$name.part"; then
    if file --mime-type -b "02-external/$name.part" | grep -q '^image/'; then
      mv "02-external/$name.part" "02-external/$name"
      echo "OK: $name"
    else
      rm -f "02-external/$name.part"; echo "NOT AN IMAGE: $name" >&2
    fi
  else
    rm -f "02-external/$name.part"; echo "FAILED: $name — open source page manually" >&2
  fi
}
fetch festive-fiends-night.png https://assets.awwwards.com/awards/element/2022/12/63a0ca427cbb6216682415.png
fetch festive-fiends-aurora.png https://assets.awwwards.com/awards/element/2022/12/63a0c96933786136450641.png
fetch nova-post-objects.png 'https://cdn.dribbble.com/userupload/4173914/file/original-91e1d7fd144c573de759efaaf9da0ef1.png?resize=2048x1536&vertical=center'
fetch nova-post-calendar.png 'https://cdn.dribbble.com/userupload/12180069/file/original-4ece05a7970b4edc2372c636c369f88b.png?resize=1600x1200&vertical=center'
fetch wrapped-imagined.png https://mir-s3-cdn-cf.behance.net/project_modules/1400/070f0a197950783.6773e18200406.png
fetch spotify-trading-cards.png https://images.squarespace-cdn.com/content/v1/6669b250e2d7b92e41f8b782/ff617149-55fc-4b87-9a2b-636da11164ff/1Spotify_tradingCards_Cards-OnRisers.png
fetch mysanta.png 'https://cdn.dribbble.com/userupload/45793085/file/fcd2b86ba5a9ee8f3fde01536c817dc5.png?resize=1600x1200'
fetch wishlist-flow.png https://cdn.dribbble.com/users/6313307/screenshots/20231359/media/2bcb676a2df66df6e6c89caa05438d1a.png
