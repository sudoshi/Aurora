import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import { Modal } from "@/components/ui/Modal";

interface AboutAbbyModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutAbbyModal({ open, onClose }: AboutAbbyModalProps) {
  return (
    <Modal open={open} onClose={onClose} size="lg" title="About Abby">
      <div className="prose">
        <AbbyAvatar size={112} className="float-right ml-4 mb-2" />
        <h3>In Memory of Abigail Geisinger</h3>
        <p>Abby is named in honor of <strong>Abigail A. Geisinger</strong> (1827-1921), the pioneering philanthropist who founded what would become one of America's most innovative healthcare systems.</p>
        <p>At the age of 85, widowed and childless, Abigail looked at her rural community of Danville, Pennsylvania, and saw a problem that no one else was solving: there was no hospital. People who fell ill had to be transported by carriage, and later by her own personal Hupmobile, to the nearest facility in Sunbury. She decided she was going to fix that.</p>
        <p>In 1912, she gathered a group of people together and set her vision into motion. She called upon the Mayo brothers themselves to recommend a physician worthy of leading her hospital. They sent her Dr. Harold Foss, who was practicing medicine on the frozen banks of the Kiwalik River in Candle, Alaska. She convinced him to come to Pennsylvania. The cornerstone was laid in 1913. When the George F. Geisinger Memorial Hospital opened on September 12, 1915, a typhoid epidemic had swept through Danville just two weeks earlier, and her hospital was already saving lives.</p>
        <p>Her motto during construction was unwavering:</p>
        <blockquote>"Make my hospital right. Make it the best."</blockquote>
        <p>She was not merely a benefactor who wrote checks. She visited patients and brought flowers from her own garden. At Christmas, she distributed baskets of fruit throughout the community. During World War I, she volunteered to care for wounded soldiers and personally contacted national leaders to offer her hospital's services. Photographs from the cornerstone ceremony show her with her head thrown back, laughing: a woman of warmth, humor, and iron determination.</p>
        <p>When Abigail Geisinger died on July 8, 1921, at the age of 94, she left over one million dollars to ensure her hospital would endure. She is buried in a cemetery overlooking the institution she built, a quiet sentinel watching over her life's greatest achievement as it grew from 44 beds and 13 acres into a health system spanning ten hospitals, training generations of physicians, and touching millions of lives.</p>
        <h3>Why We Named Her Abby</h3>
        <p>Abigail Geisinger saw that healthcare was too fragmented, too inaccessible, and too difficult for the people who needed it most. She did not accept that as the way things had to be. She built something better.</p>
        <p>Aurora exists for the same reason. Clinical case intelligence (patient data, clinical analytics, and decision support) is powerful but fragmented across systems. Clinicians spend more time wrestling with tools than answering clinical questions. Aurora brings it all under one roof, just as Abigail brought modern medicine to a community that had none.</p>
        <p>Abby, our AI assistant, carries her namesake's spirit: she helps clinicians analyze patient cases, navigate clinical data, and make the complex accessible. She is our small tribute to a woman who looked at an impossible problem and said, simply, <em>"I'm going to fix that."</em></p>
        <p className="section-note">Dedicated with admiration to the memory of Abigail A. Geisinger (1827-1921), founder of Geisinger Medical Center, Danville, Pennsylvania.</p>
      </div>
    </Modal>
  );
}
