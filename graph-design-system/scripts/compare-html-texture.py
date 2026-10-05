from PIL import Image, ImageChops, ImageStat, ImageDraw
import glob, os, json, sys
directory=sys.argv[1]
results=[]
for native in glob.glob(os.path.join(directory,'*-native.png')):
    prefix=native[:-len('-native.png')]
    a=Image.open(native).convert('RGB')
    b=Image.open(prefix+'-texture.png').convert('RGB')
    if a.size != b.size: raise RuntimeError('Screenshot dimensions differ')
    diff=ImageChops.difference(a,b)
    pixels=list(diff.getdata())
    changed=sum(max(p)>8 for p in pixels)
    stat=ImageStat.Stat(diff)
    result={'fixture':os.path.basename(prefix),'size':a.size,'meanAbsoluteChannelError':sum(stat.mean)/3,'pixelsWithChannelErrorOver8Fraction':changed/len(pixels)}
    results.append(result)
    amplified=diff.point(lambda x:min(255,x*4))
    sheet=Image.new('RGB',(a.width*3,a.height+36),'#101012')
    for index,(label,im) in enumerate([('Native HTML',a),('Captured GPU texture',b),('Difference x4',amplified)]):
        sheet.paste(im,(a.width*index,36))
        ImageDraw.Draw(sheet).text((a.width*index+8,10),label,fill='white')
    sheet.save(prefix+'-comparison.png')
with open(os.path.join(directory,'pixel-comparison.json'),'w') as output:json.dump(results,output,indent=2)
print(json.dumps(results))
