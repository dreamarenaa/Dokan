export type PersianBirthday = {day:string;month:string;year:string};
const calendar = new Intl.DateTimeFormat('en-u-ca-persian',{year:'numeric',month:'numeric',day:'numeric',timeZone:'UTC'});

export function persianBirthday(input:unknown) {
  if (!input || typeof input!=='object') return null;
  const {day,month,year} = input as Partial<PersianBirthday>;
  if (typeof day!=='string' || typeof month!=='string' || typeof year!=='string'
    || !/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return null;
  const d=Number(day),m=Number(month),y=Number(year);
  if (y<1200 || y>1600 || m<1 || m>12 || d<1 || d>31) return null;
  const today=new Date().toISOString().slice(0,10);
  const approx=Date.UTC(y+621,2,20)+(m-1)*31*86_400_000+(d-1)*86_400_000;
  for (let offset=-8;offset<=3;offset++) {
    const date=new Date(approx+offset*86_400_000);
    const parts=calendar.formatToParts(date);
    if (Number(parts.find(p=>p.type==='year')?.value)!==y || Number(parts.find(p=>p.type==='month')?.value)!==m || Number(parts.find(p=>p.type==='day')?.value)!==d) continue;
    const iso=date.toISOString().slice(0,10);
    return iso<=today ? {iso,value:{day:String(d).padStart(2,'0'),month:String(m).padStart(2,'0'),year}} : null;
  }
  return null;
}
