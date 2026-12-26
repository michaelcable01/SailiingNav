import cairocffi as c, math
for n in (180,192,512):
    s=c.ImageSurface(c.FORMAT_RGB24,n,n);x=c.Context(s);x.scale(n/100,n/100)
    x.set_source_rgb(.69,.07,.435);x.paint()
    x.set_source_rgb(1,1,1);x.set_line_width(9);x.set_line_cap(c.LINE_CAP_ROUND)
    # a fairlead: two horns guiding a line
    x.arc(50,50,25,math.radians(-55),math.radians(235));x.stroke()
    x.set_line_width(6);x.move_to(50,12);x.curve_to(50,36,50,44,50,50);x.stroke()
    x.arc(50,52,5.5,0,7);x.fill();s.write_to_png(f'icons/{n}.png')
