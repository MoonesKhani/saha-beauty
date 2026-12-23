"""Public reservation uses only owner-configured schedules and server-side locking."""
from datetime import date,datetime,time,timedelta,timezone
from collections import deque
from threading import Lock
import time as clock
from hashlib import sha256
from uuid import UUID,uuid5
from zoneinfo import ZoneInfo
from fastapi import Depends,HTTPException,Query,Request
from pydantic import Field,model_validator
from sqlalchemy import select,delete,update
from .models import Service,TeamMember,Appointment,AppointmentService,StaffService,StaffSchedule,BookingNotice,Consultation,StaffExpertise,BookingPrice
from .management import ContactInput,Input
from .packages import eligible_staff, NAIL_CODES, quote_package
TZ=ZoneInfo('Asia/Tehran')
class Assignment(Input):
 service_code:str=Field(max_length=36)
 duration_minutes:int=Field(ge=1,le=600)
class Window(Input):
 weekday:int=Field(ge=0,le=6)
 start_minute:int=Field(ge=0,lt=1440)
 end_minute:int=Field(gt=0,le=1440)
 step_minutes:int=Field(ge=5,le=120)
 @model_validator(mode='after')
 def ordered(self):
  if self.end_minute<=self.start_minute:raise ValueError('پایان باید بعد از شروع باشد.')
  return self
class Schedule(Input):
 specialty_codes:list[str]|None=Field(default=None,max_length=60)
 services:list[Assignment]=Field(max_length=30)
 windows:list[Window]=Field(max_length=7)
 @model_validator(mode='after')
 def unique(self):
  if len({s.service_code for s in self.services})!=len(self.services) or len({s.weekday for s in self.windows})!=len(self.windows):raise ValueError('خدمت یا روز تکراری است.')
  return self
class PackageSelection(ContactInput):
 quote_version:str|None=Field(default=None,min_length=64,max_length=64)
 package_code:str|None=Field(default=None,max_length=36)

class BookingIn(PackageSelection):
 request_id:UUID
 service_codes:list[str]=Field(min_length=1,max_length=16)
 staff_code:str=Field(max_length=36)
 starts_at:datetime
 @model_validator(mode='after')
 def valid(self):
  if self.starts_at.tzinfo is None:raise ValueError('منطقه زمانی لازم است.')
  if len(set(self.service_codes))!=len(self.service_codes):raise ValueError('خدمت تکراری است.')
  return self

class BookingItem(Input):
 service_codes:list[str]=Field(min_length=1,max_length=1)
 staff_code:str=Field(min_length=1,max_length=36)
 starts_at:datetime
 @model_validator(mode='after')
 def aware(self):
  if self.starts_at.tzinfo is None:raise ValueError('منطقه زمانی لازم است.')
  return self
class BatchBooking(PackageSelection):
 request_id:UUID
 items:list[BookingItem]=Field(min_length=1,max_length=16)
 @model_validator(mode='after')
 def unique(self):
  if len({x.service_codes[0] for x in self.items})!=len(self.items):raise ValueError('خدمت تکراری است.')
  return self
class ExpertiseInput(Input):
 service_codes:list[str]=Field(max_length=60)

class ReviewIn(ContactInput):
 request_id:UUID
 message:str=Field(min_length=2,max_length=2000)

def mount_booking(app,settings,session,require_admin):
 attempts={};guard=Lock()
 def throttle(request):
  identity=sha256(((request.client.host if request.client else "unknown")+settings.admin_api_token).encode()).hexdigest();now=clock.monotonic()
  with guard:
   if len(attempts)>5000:
    for key in [key for key,values in attempts.items() if not values or values[-1]<now-60]:attempts.pop(key,None)
    if len(attempts)>5000:raise HTTPException(429,"درخواست‌ها زیاد است؛ کمی بعد تلاش کنید.")
   values=attempts.setdefault(identity,deque())
   while values and values[0]<now-60:values.popleft()
   if len(values)>=12:raise HTTPException(429,"درخواست‌ها زیاد است؛ یک دقیقه بعد تلاش کنید.",headers={"Retry-After":"60"})
   values.append(now)
 def enabled():
  if not settings.booking_enabled or len(settings.admin_api_token)<32:raise HTTPException(503,'رزرو آنلاین هنوز فعال نشده است؛ با سالن هماهنگ کنید.')
 def lock(db,staff_code):
  if db.bind.dialect.name=='sqlite':db.connection().exec_driver_sql('BEGIN IMMEDIATE')
  member=db.scalar(select(TeamMember).where(TeamMember.code==staff_code).with_for_update())
  if not member or not member.is_active:raise HTTPException(422,'متخصص فعال انتخاب کنید.')
  return member
 def configuration(db,staff_code,codes,day):
  if len(codes)!=len(set(codes)) or not 1<=len(codes)<=16:raise HTTPException(422,'خدمات معتبر انتخاب کنید.')
  if day<datetime.now(TZ).date() or day>datetime.now(TZ).date()+timedelta(days=89):raise HTTPException(422,'تاریخ خارج از بازه مجاز است.')
  member=db.get(TeamMember,staff_code)
  if not member or not member.is_active:raise HTTPException(422,'متخصص فعال انتخاب کنید.')
  services=list(db.scalars(select(Service).where(Service.code.in_(codes),Service.is_active.is_(True))))
  assignments=list(db.scalars(select(StaffService).where(StaffService.staff_code==staff_code,StaffService.service_code.in_(codes))))
  if len(services)!=len(codes) or any(s.code in ['01','06'] for s in services):raise HTTPException(422,'خدمت رزروپذیر انتخاب کنید.')
  if any(not eligible_staff(db,staff_code,c) for c in codes):raise HTTPException(409,'متخصص برای این خدمت تخصص تأییدشده ندارد.')
  if len(assignments)!=len(codes):raise HTTPException(409,'متخصص برای همه خدمات انتخابی برنامه تأییدشده ندارد.')
  duration=sum(a.duration_minutes for a in assignments)
  window=db.get(StaffSchedule,(staff_code,day.weekday()))
  return duration,window
 def slots(db,staff_code,codes,day):
  duration,window=configuration(db,staff_code,codes,day)
  if not window:return []
  start=datetime.combine(day,time(),TZ)+timedelta(minutes=window.start_minute)
  end=datetime.combine(day,time(),TZ)+timedelta(minutes=window.end_minute)
  existing=list(db.scalars(select(Appointment).where(Appointment.staff_code==staff_code,Appointment.status.in_(['pending','confirmed']),Appointment.starts_at<end.astimezone(timezone.utc),Appointment.ends_at>start.astimezone(timezone.utc))))
  rows=[]
  while start+timedelta(minutes=duration)<=end:
   finish=start+timedelta(minutes=duration)
   def aware(value):return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
   busy=any(aware(a.starts_at)<finish and aware(a.ends_at)>start for a in existing)
   if start>datetime.now(TZ):rows.append({'starts_at':start.isoformat(),'ends_at':finish.isoformat(),'state':'occupied' if busy else 'available'})
   start+=timedelta(minutes=window.step_minutes)
  return rows
 def price_booking(db,data,codes):
  old=db.get(BookingPrice,str(data.request_id))
  selection={'package_code':data.package_code,'service_codes':sorted(codes)}
  if old:
   if old.selection!=selection:raise HTTPException(409,'شناسه درخواست قبلاً برای ترکیب دیگری استفاده شده است.')
   return old.quote or None
  if not data.package_code:
   db.add(BookingPrice(request_id=str(data.request_id),selection=selection,quote={}))
   return None
  quote=quote_package(db,data.package_code,codes)
  if data.quote_version is not None and data.quote_version!=quote['quote_version']:raise HTTPException(409,'تعرفه یا پکیج تغییر کرده است؛ صفحه را تازه و قیمت جدید را بررسی کنید.')
  if quote['total_toman'] is None:raise HTTPException(409,'قیمت نهایی پکیج مشخص نیست؛ تعرفه‌ها و خدمات باید از پنل تکمیل شوند.')
  db.add(BookingPrice(request_id=str(data.request_id),selection=selection,quote=quote));return quote
 @app.get('/api/v1/booking/catalog')
 def catalog(db=Depends(session)):
  return {'enabled':settings.booking_enabled and len(settings.admin_api_token)>=32,'requires_login':settings.booking_require_otp,'payment_enabled':False,'batch_enabled':True,'reviews_enabled':True,'services':[{'code':s.code,'name':s.name,'description':s.description,'price_toman':s.price_toman,'category':'مو' if s.code.startswith('hair-') else 'سایر خدمات'} for s in db.scalars(select(Service).where(Service.is_active.is_(True),Service.code.not_in(['01','06'])).order_by(Service.sort_order))],'team':[{'code':s.code,'name':s.name,'role':s.role,'bio':s.bio,'parent_code':s.parent_code,'service_codes':[c for c in db.scalars(select(StaffExpertise.service_code).where(StaffExpertise.staff_code==s.code)) if c not in NAIL_CODES or s.code=='02']} for s in db.scalars(select(TeamMember).where(TeamMember.is_active.is_(True)).order_by(TeamMember.sort_order))]}
 @app.get('/api/v1/booking/availability')
 def availability(staff_code:str=Query(max_length=36),services:str=Query(max_length=600),day:date=Query(),db=Depends(session)):
  enabled();return {'slots':slots(db,staff_code,services.split(','),day),'timezone':'Asia/Tehran'}
 @app.post('/api/v1/booking/reservations',status_code=201)
 def reserve(data:BookingIn,request:Request,db=Depends(session)):
  enabled()
  origin=request.headers.get('origin')
  if origin and origin!=str(request.base_url).rstrip('/'):raise HTTPException(403,'درخواست باید از همین سایت ارسال شود.')
  from .customer_auth import require_booking_customer
  require_booking_customer(db,settings,request,data.phone)
  throttle(request)
  lock(db,data.staff_code)
  quote=price_booking(db,data,data.service_codes)
  old=db.get(Appointment,str(data.request_id))
  if old:
   previous=list(db.scalars(select(AppointmentService.service_code).where(AppointmentService.appointment_id==old.id)))
   start=old.starts_at if old.starts_at.tzinfo else old.starts_at.replace(tzinfo=timezone.utc)
   if old.phone!=data.phone or start!=data.starts_at or old.staff_code!=data.staff_code or sorted(previous)!=sorted(data.service_codes):raise HTTPException(409,'شناسه درخواست قبلاً استفاده شده است.')
   return {'reference':old.id,'status':old.status,'payment_required':False, 'quote':quote}
  choices=slots(db,data.staff_code,data.service_codes,data.starts_at.astimezone(TZ).date())
  chosen=next((s for s in choices if datetime.fromisoformat(s['starts_at'])==data.starts_at),None)
  if not chosen or chosen['state']!='available':raise HTTPException(409,'این بازه آزاد نیست؛ جدول را تازه کنید.')
  appointment=Appointment(id=str(data.request_id),customer_name=data.customer_name,phone=data.phone,service_code=data.service_codes[0],staff_code=data.staff_code,starts_at=data.starts_at.astimezone(timezone.utc),ends_at=datetime.fromisoformat(chosen['ends_at']).astimezone(timezone.utc),status='confirmed')
  db.add(appointment);db.flush()
  db.add(BookingNotice(appointment_id=appointment.id,seen=False))
  db.add_all([AppointmentService(appointment_id=appointment.id,service_code=code) for code in data.service_codes])
  from .sms_outbox import queue_booking_sms
  queue_booking_sms(db,settings,appointment,request)
  db.commit()
  return {'reference':appointment.id,'status':'confirmed','payment_required':False, 'quote':quote}

 @app.post('/api/v1/booking/reservations/batch',status_code=201)
 def reserve_batch(data:BatchBooking,request:Request,db=Depends(session)):
  enabled()
  origin=request.headers.get('origin')
  if origin and origin!=str(request.base_url).rstrip('/'):raise HTTPException(403,'درخواست باید از همین سایت ارسال شود.')
  from .customer_auth import require_booking_customer
  require_booking_customer(db,settings,request,data.phone)
  throttle(request)
  staff_codes=sorted({item.staff_code for item in data.items})
  lock(db,staff_codes[0])
  for code in staff_codes[1:]:
   member=db.scalar(select(TeamMember).where(TeamMember.code==code).with_for_update())
   if not member or not member.is_active:raise HTTPException(422,'متخصص فعال انتخاب کنید.')
  quote=price_booking(db,data,[item.service_codes[0] for item in data.items])
  references=[];windows=[]
  for item in data.items:
   identity=str(uuid5(data.request_id,item.service_codes[0]));old=db.get(Appointment,identity)
   if old:
    start=old.starts_at if old.starts_at.tzinfo else old.starts_at.replace(tzinfo=timezone.utc)
    end=old.ends_at if old.ends_at.tzinfo else old.ends_at.replace(tzinfo=timezone.utc)
    if old.phone!=data.phone or old.customer_name!=data.customer_name or old.staff_code!=item.staff_code or old.service_code!=item.service_codes[0] or start!=item.starts_at or old.status!='confirmed':raise HTTPException(409,'شناسه درخواست قبلاً استفاده شده است.')
   else:
    choices=slots(db,item.staff_code,item.service_codes,item.starts_at.astimezone(TZ).date())
    chosen=next((x for x in choices if datetime.fromisoformat(x['starts_at'])==item.starts_at),None)
    if not chosen or chosen['state']!='available':raise HTTPException(409,'یکی از بازه‌ها آزاد نیست؛ هیچ نوبتی ثبت نشد. جدول را تازه کنید.')
    start=item.starts_at.astimezone(timezone.utc);end=datetime.fromisoformat(chosen['ends_at']).astimezone(timezone.utc)
    db.add(Appointment(id=identity,customer_name=data.customer_name,phone=data.phone,service_code=item.service_codes[0],staff_code=item.staff_code,starts_at=start,ends_at=end,status='confirmed'));db.flush()
    db.add(BookingNotice(appointment_id=identity,seen=False));db.add(AppointmentService(appointment_id=identity,service_code=item.service_codes[0]))
    from .sms_outbox import queue_booking_sms
    queue_booking_sms(db,settings,db.get(Appointment,identity),request)
   if any(a<end and b>start for a,b in windows):raise HTTPException(409,'زمان خدمات مشتری هم‌پوشانی دارد؛ هیچ نوبت جدیدی ثبت نشد.')
   windows.append((start,end));references.append(identity)
  db.commit();return {'references':references,'status':'confirmed','payment_required':False, 'quote':quote}
 @app.post('/api/v1/reviews',status_code=201)
 def submit_review(data:ReviewIn,request:Request,db=Depends(session)):
  if len(settings.admin_api_token)<32:raise HTTPException(503,'دریافت نظر هنوز فعال نیست.')
  origin=request.headers.get('origin')
  if origin and origin!=str(request.base_url).rstrip('/'):raise HTTPException(403,'درخواست باید از همین سایت ارسال شود.')
  throttle(request)
  identity=str(data.request_id);old=db.get(Consultation,identity)
  if old and (old.phone!=data.phone or old.customer_name!=data.customer_name or old.message!=data.message or old.topic!='نظر مشتری'):raise HTTPException(409,'شناسه درخواست قبلاً استفاده شده است.')
  if not old:
   db.add(Consultation(id=identity,customer_name=data.customer_name,phone=data.phone,topic='نظر مشتری',message=data.message,status='new'));db.commit()
  return {'status':'received','reference':identity,'published':False}
 @app.get('/api/v1/admin/booking-notifications',dependencies=[Depends(require_admin)])
 def notices(db=Depends(session)):
  return {'ids':list(db.scalars(select(BookingNotice.appointment_id).join(Appointment).where(BookingNotice.seen.is_(False),Appointment.status=='confirmed')))}
 @app.post('/api/v1/admin/booking-notifications/seen',dependencies=[Depends(require_admin)])
 def seen(ids:list[UUID],db=Depends(session)):
  if len(ids)>200:raise HTTPException(422,'حداکثر ۲۰۰ اعلان را انتخاب کنید.')
  db.execute(update(BookingNotice).where(BookingNotice.appointment_id.in_([key for x in ids for key in (str(x),x.hex)])).values(seen=True));db.commit();return {'status':'saved'}
 @app.get('/api/v1/admin/scheduling/{staff_code}',dependencies=[Depends(require_admin)])
 def schedule(staff_code:str,db=Depends(session)):
  if not db.get(TeamMember,staff_code):raise HTTPException(404,'متخصص پیدا نشد.')
  return {'services':[{'service_code':s.service_code,'duration_minutes':s.duration_minutes} for s in db.scalars(select(StaffService).where(StaffService.staff_code==staff_code))],'windows':[{'weekday':s.weekday,'start_minute':s.start_minute,'end_minute':s.end_minute,'step_minutes':s.step_minutes} for s in db.scalars(select(StaffSchedule).where(StaffSchedule.staff_code==staff_code))]}
 @app.put('/api/v1/admin/scheduling/{staff_code}',dependencies=[Depends(require_admin)])
 def configure(staff_code:str,data:Schedule,db=Depends(session)):
  lock(db,staff_code)
  valid=set(db.scalars(select(Service.code).where(Service.is_active.is_(True),Service.code.not_in(['01','06']))))
  if any(s.service_code not in valid for s in data.services):raise HTTPException(422,'خدمت فعال و رزروپذیر انتخاب کنید.')
  specialty_codes=data.specialty_codes if data.specialty_codes is not None else [s.service_code for s in data.services]
  if len(set(specialty_codes))!=len(specialty_codes) or any(code not in valid for code in specialty_codes):raise HTTPException(422,'تخصص‌های معتبر انتخاب کنید.')
  if any(s.service_code not in specialty_codes for s in data.services):raise HTTPException(422,'برای خدمات برنامه‌دار تخصص تأییدشده انتخاب کنید.')
  if staff_code!='02' and any(code in NAIL_CODES for code in specialty_codes):raise HTTPException(422,'ناخن، مانیکور، پدیکور و ژلیش فقط برای کوثر عبدالخانی است.')
  if data.specialty_codes is not None:
   db.execute(delete(StaffExpertise).where(StaffExpertise.staff_code==staff_code))
   db.add_all([StaffExpertise(staff_code=staff_code,service_code=code) for code in specialty_codes])
  else:
   for code in specialty_codes:
    if not db.get(StaffExpertise,(staff_code,code)):db.add(StaffExpertise(staff_code=staff_code,service_code=code))
  db.execute(delete(StaffService).where(StaffService.staff_code==staff_code));db.execute(delete(StaffSchedule).where(StaffSchedule.staff_code==staff_code))
  db.add_all([StaffService(staff_code=staff_code,**s.model_dump()) for s in data.services]);db.add_all([StaffSchedule(staff_code=staff_code,**s.model_dump()) for s in data.windows]);db.commit();return {'status':'saved'}

 @app.get('/api/v1/admin/expertise/{staff_code}',dependencies=[Depends(require_admin)])
 def expertise(staff_code:str,db=Depends(session)):
  if not db.get(TeamMember,staff_code):raise HTTPException(404,'متخصص پیدا نشد.')
  return {'service_codes':list(db.scalars(select(StaffExpertise.service_code).where(StaffExpertise.staff_code==staff_code)))}
 @app.put('/api/v1/admin/expertise/{staff_code}',dependencies=[Depends(require_admin)])
 def save_expertise(staff_code:str,data:ExpertiseInput,db=Depends(session)):
  lock(db,staff_code)
  if len(set(data.service_codes))!=len(data.service_codes):raise HTTPException(422,'خدمت تکراری است.')
  for code in data.service_codes:
   service=db.get(Service,code)
   if not service or not service.is_active or code in ['01','06']:raise HTTPException(422,'خدمت فعال انتخاب کنید.')
   if code in NAIL_CODES and staff_code!='02':raise HTTPException(422,'این خدمات فقط برای کوثر عبدالخانی است.')
  db.execute(delete(StaffExpertise).where(StaffExpertise.staff_code==staff_code))
  db.execute(delete(StaffService).where(StaffService.staff_code==staff_code,StaffService.service_code.not_in(data.service_codes)))
  db.add_all([StaffExpertise(staff_code=staff_code,service_code=c) for c in data.service_codes]);db.commit()
  return {'status':'saved'}
