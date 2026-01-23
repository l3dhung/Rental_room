import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { z } from 'zod';
import { SEOHead } from '@/components/SEOHead';

// Input validation schema
const eventSchema = z.object({
  title: z.string()
    .trim()
    .min(1, 'Vui lòng nhập tiêu đề')
    .max(200, 'Tiêu đề tối đa 200 ký tự'),
  creator: z.string()
    .trim()
    .min(1, 'Vui lòng nhập tên người tổ chức')
    .max(100, 'Tên người tổ chức tối đa 100 ký tự'),
  description: z.string()
    .trim()
    .min(1, 'Vui lòng nhập mô tả')
    .max(2000, 'Mô tả tối đa 2000 ký tự'),
  date: z.string()
    .trim()
    .min(1, 'Vui lòng nhập ngày')
    .max(50, 'Ngày tối đa 50 ký tự'),
  time: z.string()
    .trim()
    .min(1, 'Vui lòng nhập thời gian')
    .max(50, 'Thời gian tối đa 50 ký tự'),
  address: z.string()
    .trim()
    .min(1, 'Vui lòng nhập địa chỉ')
    .max(300, 'Địa chỉ tối đa 300 ký tự'),
  target_date: z.string()
    .refine((val) => {
      const date = new Date(val);
      return !isNaN(date.getTime());
    }, 'Định dạng ngày/giờ không hợp lệ'),
});

interface Event {
  id: string;
  title: string;
  creator: string;
  description: string;
  date: string;
  time: string;
  address: string;
  background_image_url: string;
  target_date: string;
}

const Admin = () => {
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      navigate('/auth');
      return;
    }

    // Check if user has admin role
    const { data: roles, error } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', session.user.id)
      .eq('role', 'admin')
      .single();

    if (error || !roles) {
      toast({
        title: 'Từ chối truy cập',
        description: 'Bạn không có quyền quản trị',
        variant: 'destructive',
      });
      navigate('/');
      return;
    }

    setIsAdmin(true);
    setLoading(false);
    fetchEvents();
  };

  const fetchEvents = async () => {
    const { data, error } = await supabase
      .from('events')
      .select('*');

    if (error) {
      toast({
        title: 'Lỗi',
        description: error.message,
        variant: 'destructive',
      });
    } else {
      setEvents(data || []);
      if (data && data.length > 0) {
        setSelectedEvent(data[0]);
      }
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate('/auth');
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0] || !selectedEvent) return;
    
    const file = e.target.files[0];
    
    // Validate file type
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      toast({
        title: 'Định dạng tệp không hợp lệ',
        description: 'Vui lòng tải lên ảnh JPG, PNG, GIF hoặc WebP',
        variant: 'destructive',
      });
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: 'Tệp quá lớn',
        description: 'Ảnh phải nhỏ hơn 5MB',
        variant: 'destructive',
      });
      return;
    }

    setUploading(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Not authenticated');

      const fileExt = file.name.split('.').pop();
      // Organize uploads by user_id as required by storage policies
      const fileName = `${session.user.id}/${selectedEvent.id}-${Date.now()}.${fileExt}`;
      
      const { error: uploadError } = await supabase.storage
        .from('event-images')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('event-images')
        .getPublicUrl(fileName);

      setSelectedEvent({ ...selectedEvent, background_image_url: publicUrl });
      
      toast({
        title: 'Thành công',
        description: 'Tải ảnh lên thành công',
      });
    } catch (error: any) {
      toast({
        title: 'Lỗi',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;

    // Convert datetime-local string to ISO timestamp
    const targetDateISO = selectedEvent.target_date.includes('T') 
      ? new Date(selectedEvent.target_date).toISOString()
      : selectedEvent.target_date;

    // Validate event data
    try {
      eventSchema.parse({
        title: selectedEvent.title,
        creator: selectedEvent.creator,
        description: selectedEvent.description,
        date: selectedEvent.date,
        time: selectedEvent.time,
        address: selectedEvent.address,
        target_date: targetDateISO,
      });
    } catch (validationError) {
      if (validationError instanceof z.ZodError) {
        toast({
          title: 'Dữ liệu không hợp lệ',
          description: validationError.errors[0].message,
          variant: 'destructive',
        });
        return;
      }
    }

    const { error } = await supabase
      .from('events')
      .update({
        title: selectedEvent.title.trim(),
        creator: selectedEvent.creator.trim(),
        description: selectedEvent.description.trim(),
        date: selectedEvent.date.trim(),
        time: selectedEvent.time.trim(),
        address: selectedEvent.address.trim(),
        background_image_url: selectedEvent.background_image_url,
        target_date: targetDateISO,
      })
      .eq('id', selectedEvent.id);

    if (error) {
      toast({
        title: 'Lỗi',
        description: error.message,
        variant: 'destructive',
      });
    } else {
      toast({
        title: 'Thành công',
        description: 'Cập nhật sự kiện thành công',
      });
      fetchEvents();
    }
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center">Đang tải...</div>;
  }

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="min-h-screen bg-white p-8">
      <SEOHead 
        title="Bảng điều khiển quản trị"
        description="Quản lý sự kiện và nội dung cho nền tảng của bạn"
      />
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-normal text-[#1A1A1A] tracking-[-0.02em]">
            Event CMS
          </h1>
          <Button onClick={handleSignOut} variant="outline">
            Đăng xuất
          </Button>
        </div>

        {selectedEvent && (
          <form onSubmit={handleSave} className="space-y-6">
            <div>
              <label className="text-[#1A1A1A] text-sm font-normal uppercase mb-2 block">
                Tiêu đề sự kiện
              </label>
              <Input
                value={selectedEvent.title}
                onChange={(e) =>
                  setSelectedEvent({ ...selectedEvent, title: e.target.value })
                }
                className="border-[#1A1A1A]"
              />
            </div>

            <div>
              <label className="text-[#1A1A1A] text-sm font-normal uppercase mb-2 block">
                Người tổ chức
              </label>
              <Input
                value={selectedEvent.creator}
                onChange={(e) =>
                  setSelectedEvent({ ...selectedEvent, creator: e.target.value })
                }
                className="border-[#1A1A1A]"
              />
            </div>

            <div>
              <label className="text-[#1A1A1A] text-sm font-normal uppercase mb-2 block">
                Mô tả
              </label>
              <Textarea
                value={selectedEvent.description}
                onChange={(e) =>
                  setSelectedEvent({ ...selectedEvent, description: e.target.value })
                }
                className="border-[#1A1A1A] min-h-[120px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[#1A1A1A] text-sm font-normal uppercase mb-2 block">
                Ngày
                </label>
                <Input
                  value={selectedEvent.date}
                  onChange={(e) =>
                    setSelectedEvent({ ...selectedEvent, date: e.target.value })
                  }
                  className="border-[#1A1A1A]"
                />
              </div>

              <div>
                <label className="text-[#1A1A1A] text-sm font-normal uppercase mb-2 block">
                Thời gian
                </label>
                <Input
                  value={selectedEvent.time}
                  onChange={(e) =>
                    setSelectedEvent({ ...selectedEvent, time: e.target.value })
                  }
                  className="border-[#1A1A1A]"
                />
              </div>
            </div>

            <div>
              <label className="text-[#1A1A1A] text-sm font-normal uppercase mb-2 block">
                Địa chỉ
              </label>
              <Input
                value={selectedEvent.address}
                onChange={(e) =>
                  setSelectedEvent({ ...selectedEvent, address: e.target.value })
                }
                className="border-[#1A1A1A]"
              />
            </div>

            <div>
              <label className="text-[#1A1A1A] text-sm font-normal uppercase mb-2 block">
                Ảnh nền
              </label>
              {selectedEvent.background_image_url && (
                <img 
                  src={selectedEvent.background_image_url} 
                  alt="Current background" 
                   
                  className="w-full h-32 object-cover mb-2 rounded"
                />
              )}
              <Input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                disabled={uploading}
                className="border-[#1A1A1A]"
              />
              {uploading && <p className="text-sm text-[#1A1A1A] mt-1">Đang tải lên...</p>}
            </div>

            <div>
              <label className="text-[#1A1A1A] text-sm font-normal uppercase mb-2 block">
                Thời điểm bắt đầu (YYYY-MM-DD HH:MM:SS)
              </label>
              <Input
                type="datetime-local"
                value={selectedEvent.target_date.slice(0, 16)}
                onChange={(e) =>
                  setSelectedEvent({ ...selectedEvent, target_date: e.target.value })
                }
                className="border-[#1A1A1A]"
              />
            </div>

            <Button type="submit" className="w-full bg-[#1A1A1A] text-white hover:bg-opacity-90">
              Lưu thay đổi
            </Button>
          </form>
        )}
      </div>
    </div>
  );
};

export default Admin;
