import cv2
import numpy as np
import os
import random

# Configuration
NUM_PAIRS = 500 # Generates 500 before/after pairs (1000 images total)
IMG_SIZE = 640
OUTPUT_DIR = "datasets/cyanoscan"
CLASSES = {"cyano_gas_vesicle": 0, "non_responsive": 1}

def create_dirs():
    dirs = [
        f"{OUTPUT_DIR}/images/train", f"{OUTPUT_DIR}/images/val",
        f"{OUTPUT_DIR}/labels/train", f"{OUTPUT_DIR}/labels/val",
        f"{OUTPUT_DIR}/pairs" # To visually inspect the before/after effect
    ]
    for d in dirs:
        os.makedirs(d, exist_ok=True)

def generate_background():
    # Base dark water background
    bg = np.random.randint(10, 40, (IMG_SIZE, IMG_SIZE, 3), dtype=np.uint8)
    # Add noise/turbidity
    noise = np.random.normal(0, 15, (IMG_SIZE, IMG_SIZE, 3)).astype(np.uint8)
    bg = cv2.add(bg, noise)
    return cv2.GaussianBlur(bg, (5, 5), 0)

def draw_particle(img, x, y, radius, color, is_cyano, post_pulse=False):
    # If post-pulse and it's cyano, drastically reduce brightness and simulate gas collapse
    if is_cyano and post_pulse:
        color = (int(color[0]*0.4), int(color[1]*0.4), int(color[2]*0.4))
        radius = max(2, int(radius * 0.8)) # Shrinks slightly
        y += random.randint(5, 15) # Sinks downwards
        
    # Draw irregular blob for realistic algae/dirt look
    cv2.circle(img, (x, y), radius, color, -1)
    cv2.circle(img, (x+2, y-2), int(radius*0.7), color, -1)
    return x, y, radius * 2 # Return approx bounding box center and size

def generate_dataset():
    create_dirs()
    print(f"Generating {NUM_PAIRS} synthetic image pairs...")

    for i in range(NUM_PAIRS):
        # 80% train, 20% validation split
        split = "train" if random.random() < 0.8 else "val"
        
        img_before = generate_background()
        img_after = img_before.copy()
        
        labels = []
        num_particles = random.randint(5, 20)
        
        for _ in range(num_particles):
            x = random.randint(40, IMG_SIZE - 40)
            y = random.randint(40, IMG_SIZE - 40)
            radius = random.randint(4, 12)
            
            is_cyano = random.choice([True, False])
            
            if is_cyano:
                color = (50, 220, 100) # Bright green
                class_id = CLASSES["cyano_gas_vesicle"]
            else:
                color = (100, 150, 180) # Grey/Brown dirt or harmless algae
                class_id = CLASSES["non_responsive"]

            # Draw on before image
            draw_particle(img_before, x, y, radius, color, is_cyano, post_pulse=False)
            
            # Draw on after image (applies physics if cyano)
            final_x, final_y, bbox_size = draw_particle(img_after, x, y, radius, color, is_cyano, post_pulse=True)
            
            # YOLO format: class x_center y_center width height (normalized 0 to 1)
            nx, ny = x / IMG_SIZE, y / IMG_SIZE
            nw, nh = bbox_size / IMG_SIZE, bbox_size / IMG_SIZE
            labels.append(f"{class_id} {nx:.6f} {ny:.6f} {nw:.6f} {nh:.6f}")

        # Save files
        base_name = f"synth_{i:04d}"
        
        # Save images
        cv2.imwrite(f"{OUTPUT_DIR}/images/{split}/{base_name}_before.jpg", img_before)
        cv2.imwrite(f"{OUTPUT_DIR}/images/{split}/{base_name}_after.jpg", img_after)
        
        # Save YOLO labels (We label the 'before' image to train the detector to find the particles)
        with open(f"{OUTPUT_DIR}/labels/{split}/{base_name}_before.txt", "w") as f:
            f.write("\n".join(labels))
            
        # Save a side-by-side composite to the pairs folder so you can inspect the optical effect
        composite = np.hstack((img_before, img_after))
        cv2.imwrite(f"{OUTPUT_DIR}/pairs/{base_name}_comparison.jpg", composite)

    print(f"Dataset generated successfully in ./{OUTPUT_DIR}/")
    print("Ready for YOLOv8 and CNN training.")

if __name__ == "__main__":
    generate_dataset()